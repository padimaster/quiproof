package com.padimaster.app.passport.features

import android.content.Context
import android.nfc.Tag
import android.nfc.tech.IsoDep
import android.util.Log
import com.padimaster.app.passport.core.nfc.NfcConnectionManager
import com.padimaster.app.passport.core.nfc.NfcTagReader
import com.padimaster.app.passport.core.utils.ByteUtils
import com.padimaster.app.passport.domain.models.*
import com.padimaster.app.passport.features.authentication.BacAuthenticator
import com.padimaster.app.passport.features.reading.DataGroupReader
import com.padimaster.app.passport.features.reading.strategies.PlainCommandStrategy
import com.padimaster.app.passport.features.reading.strategies.SfidStrategy
import com.padimaster.app.passport.features.reading.strategies.StandardPassportStrategy
import org.jmrtd.PassportService
import org.jmrtd.lds.icao.DG1File
import org.jmrtd.lds.icao.DG2File
import org.jmrtd.lds.icao.DG11File
import org.jmrtd.lds.icao.DG12File
import org.jmrtd.lds.icao.DG14File
import org.jmrtd.lds.SODFile

/**
 * Orchestrates the entire passport reading flow
 * 
 * Responsibilities:
 * - Coordinate connection, authentication, and reading
 * - Try multiple reading strategies
 * - Manage lifecycle of connections and services
 * - Report progress
 */
class PassportOrchestrator(
    private val context: Context
) {
    
    private val logger = Logger("PassportOrchestrator")
    
    private var connectionManager: NfcConnectionManager? = null
    private var authenticator: BacAuthenticator? = null
    
    // Store raw files for passive authentication
    private var dg1FileRaw: DG1File? = null
    private var dg2FileRaw: DG2File? = null
    private var dg11FileRaw: DG11File? = null
    private var dg12FileRaw: DG12File? = null
    private var dg14FileRaw: DG14File? = null
    private var sodFileRaw: SODFile? = null
    
    /**
     * Read raw data from NFC chip (Phase 1)
     * This demonstrates basic communication without authentication
     */
    fun readRawData(tag: Tag): PassportResult<RawResponse> {
        logger.d("========================================")
        logger.d("PHASE 1: Reading Raw Data")
        logger.d("========================================")
        
        return try {
            // Create connection manager
            val connManager = NfcConnectionManager(tag)
            connectionManager = connManager
            
            // Connect to tag
            val isoDep = when (val connectResult = connManager.connect()) {
                is PassportResult.Success -> connectResult.data
                is PassportResult.Error -> return PassportResult.Error(connectResult.error)
            }
            
            logger.d("✓ Connected to NFC chip")
            
            // Get and log chip info
            connManager.getChipInfo()?.let { chipInfo ->
                logger.d("Chip Info:")
                logger.d("  - Timeout: ${chipInfo.timeout}ms")
                logger.d("  - Max Length: ${chipInfo.maxTransceiveLength} bytes")
                logger.d("  - Extended Length: ${chipInfo.extendedLengthSupported}")
            }
            
            // Create reader and select application
            val reader = NfcTagReader(isoDep)
            
            logger.d("Selecting eMRTD application...")
            when (val selectResult = reader.selectApplication()) {
                is PassportResult.Success -> {
                    val response = selectResult.data
                    logger.d("✓ Application selected")
                    logger.d("Status: ${response.statusWord.hex} - ${response.statusWord.message}")
                    
                    // Log hex dump
                    val hexDump = ByteUtils.createHexDump(response.data)
                    hexDump.forEach { line -> logger.d(line) }
                    
                    PassportResult.Success(response)
                }
                is PassportResult.Error -> PassportResult.Error(selectResult.error)
            }
            
        } catch (e: Exception) {
            logger.e("Error in readRawData", e)
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read raw data: ${e.message}",
                    phase = "raw_read",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Read full passport data with authentication (Phase 2)
     */
    fun readFullPassport(
        tag: Tag,
        credentials: BacCredentials,
        onProgress: ((ReadPhase, String) -> Unit)? = null
    ): PassportResult<PassportData> {
        
        logger.d("========================================")
        logger.d("PHASE 2: Full Passport Read")
        logger.d("========================================")
        
        return try {
            // Step 1: Connection
            onProgress?.invoke(ReadPhase.CONNECTION, "Connecting to passport chip...")
            
            val connManager = connectionManager ?: NfcConnectionManager(tag)
            connectionManager = connManager
            
            val isoDep = when (val connectResult = connManager.connect()) {
                is PassportResult.Success -> connectResult.data
                is PassportResult.Error -> return PassportResult.Error(connectResult.error)
            }
            
            logger.d("✓ Connected")
            
            // Step 2: Authentication
            onProgress?.invoke(ReadPhase.AUTHENTICATION, "Authenticating with BAC...")
            
            val auth = BacAuthenticator(isoDep)
            authenticator = auth
            
            val service = when (val authResult = auth.authenticate(credentials)) {
                is PassportResult.Success -> authResult.data
                is PassportResult.Error -> return PassportResult.Error(authResult.error)
            }
            
            logger.d("✓ Authenticated (select applet already done in authenticator)")
            
            // Step 3: Read DG1 (try multiple strategies)
            onProgress?.invoke(ReadPhase.READING_DG1, "Reading DG1 (MRZ data)...")
            
            val mrzData = readDG1WithStrategies(service, isoDep)
            
            logger.d("✓ DG1 read successfully")
            
            // Step 4: Read DG2 (Photo) - optional, don't fail if not available
            onProgress?.invoke(ReadPhase.READING_DG2, "Reading DG2 (Photo)...")
            
            val reader = DataGroupReader(service, context)
            val photoData = when (val photoResult = reader.readDG2()) {
                is PassportResult.Success -> {
                    logger.d("✓ DG2 (Photo) read successfully")
                    photoResult.data
                }
                is PassportResult.Error -> {
                    logger.w("Could not read DG2 (Photo): ${photoResult.error.message}")
                    null // Photo is optional, continue without it
                }
            }
            
            // Step 5: Read DG11 (Additional Personal Details) - optional, don't fail if not available
            onProgress?.invoke(ReadPhase.READING_DG11, "Reading DG11 (Additional Personal Details)...")
            
            val dg11Data = when (val dg11Result = reader.readDG11()) {
                is PassportResult.Success -> {
                    logger.d("✓ DG11 (Additional Personal Details) read successfully")
                    dg11Result.data
                }
                is PassportResult.Error -> {
                    logger.w("Could not read DG11 (Additional Personal Details): ${dg11Result.error.message}")
                    null // DG11 is optional, continue without it
                }
            }
            
            // Step 6: Read DG12 (Additional Document Details) - optional, don't fail if not available
            onProgress?.invoke(ReadPhase.READING_DG12, "Reading DG12 (Additional Document Details)...")
            
            val dg12Data = when (val dg12Result = reader.readDG12()) {
                is PassportResult.Success -> {
                    logger.d("✓ DG12 (Additional Document Details) read successfully")
                    dg12Result.data
                }
                is PassportResult.Error -> {
                    logger.w("Could not read DG12 (Additional Document Details): ${dg12Result.error.message}")
                    null // DG12 is optional, continue without it
                }
            }
            
            // Step 7: Read DG14 (Security Options) - optional, don't fail if not available
            onProgress?.invoke(ReadPhase.READING_DG14, "Reading DG14 (Security Options)...")
            
            val dg14Data = when (val dg14Result = reader.readDG14()) {
                is PassportResult.Success -> {
                    logger.d("✓ DG14 (Security Options) read successfully")
                    dg14Result.data
                }
                is PassportResult.Error -> {
                    logger.w("Could not read DG14 (Security Options): ${dg14Result.error.message}")
                    null // DG14 is optional, continue without it
                }
            }
            
            // Step 8: Read SOD
            onProgress?.invoke(ReadPhase.READING_SOD, "Reading SOD (Security Object)...")
            
            val sodData = when (val sodResult = reader.readSOD()) {
                is PassportResult.Success -> sodResult.data
                is PassportResult.Error -> return PassportResult.Error(sodResult.error)
            }
            
            logger.d("✓ SOD read successfully")
            
            // Step 9: Passive Authentication
            onProgress?.invoke(ReadPhase.PASSIVE_AUTH, "Performing passive authentication...")
            
            val passiveAuthResult = try {
                // Get raw files for passive authentication
                val dg1In = service.getInputStream(PassportService.EF_DG1)
                dg1FileRaw = DG1File(dg1In)
                
                dg2FileRaw = if (photoData != null) {
                    try {
                        val dg2In = service.getInputStream(PassportService.EF_DG2)
                        DG2File(dg2In)
                    } catch (e: Exception) {
                        null
                    }
                } else null
                
                dg11FileRaw = if (dg11Data != null) {
                    try {
                        val dg11In = service.getInputStream(PassportService.EF_DG11)
                        DG11File(dg11In)
                    } catch (e: Exception) {
                        null
                    }
                } else null
                
                dg12FileRaw = if (dg12Data != null) {
                    try {
                        val dg12In = service.getInputStream(PassportService.EF_DG12)
                        DG12File(dg12In)
                    } catch (e: Exception) {
                        null
                    }
                } else null
                
                dg14FileRaw = if (dg14Data != null) {
                    try {
                        val dg14In = service.getInputStream(PassportService.EF_DG14)
                        DG14File(dg14In)
                    } catch (e: Exception) {
                        null
                    }
                } else null
                
                val sodIn = service.getInputStream(PassportService.EF_SOD)
                sodFileRaw = SODFile(sodIn)
                
                reader.performPassiveAuth(dg1FileRaw!!, dg2FileRaw, dg11FileRaw, dg12FileRaw, dg14FileRaw, sodFileRaw!!)
            } catch (e: Exception) {
                logger.w("Could not perform passive authentication: ${e.message}")
                null
            }
            
            logger.d("✓ Passive authentication ${if (passiveAuthResult?.success == true) "succeeded" else "completed"}")
            
            // Step 8: Complete
            onProgress?.invoke(ReadPhase.COMPLETE, "Passport data read successfully")
            
            logger.d("========================================")
            logger.d("FULL PASSPORT READ COMPLETE")
            logger.d("========================================")
            
            // Encode raw DG1 and SOD data to base64
            val dg1Base64 = dg1FileRaw?.encoded?.let {
                android.util.Base64.encodeToString(it, android.util.Base64.NO_WRAP)
            }
            val sodBase64 = sodFileRaw?.encoded?.let {
                android.util.Base64.encodeToString(it, android.util.Base64.NO_WRAP)
            }
            
            PassportResult.Success(
                PassportData(
                    mrz = mrzData,
                    sod = sodData,
                    photo = photoData,
                    dg11 = dg11Data,
                    dg12 = dg12Data,
                    dg14 = dg14Data,
                    passiveAuth = passiveAuthResult,
                    dg1Base64 = dg1Base64,
                    sodBase64 = sodBase64
                )
            )
            
        } catch (e: Exception) {
            logger.e("Error in readFullPassport", e)
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read passport: ${e.message}",
                    phase = "full_read",
                    cause = e
                )
            )
            
        } finally {
            // Always clean up
            cleanup()
        }
    }
    
    /**
     * Try multiple strategies to read DG1
     * Different card types require different approaches
     */
    private fun readDG1WithStrategies(service: PassportService, isoDep: IsoDep): MrzData {
        logger.d("========================================")
        logger.d("Reading DG1 with multiple strategies")
        logger.d("========================================")
        
        // Strategy 1: Standard PassportService (works for most passports)
        val standardStrategy = StandardPassportStrategy(service)
        logger.d("Trying: ${standardStrategy.name}")
        
        when (val result = standardStrategy.readDG1()) {
            is PassportResult.Success -> {
                logger.d("✓ Success with ${standardStrategy.name}")
                return result.data
            }
            is PassportResult.Error -> {
                logger.w("${standardStrategy.name} failed: ${result.error.message}")
            }
        }
        
        // Strategy 2: Plain commands (for eID cards without secure messaging)
        val plainStrategy = PlainCommandStrategy(isoDep)
        logger.d("Trying: ${plainStrategy.name}")
        
        when (val result = plainStrategy.readDG1()) {
            is PassportResult.Success -> {
                logger.d("✓ Success with ${plainStrategy.name}")
                return result.data
            }
            is PassportResult.Error -> {
                logger.w("${plainStrategy.name} failed: ${result.error.message}")
            }
        }
        
        // Strategy 3: SFID method (last resort)
        val sfidStrategy = SfidStrategy(isoDep)
        logger.d("Trying: ${sfidStrategy.name}")
        
        when (val result = sfidStrategy.readDG1()) {
            is PassportResult.Success -> {
                logger.d("✓ Success with ${sfidStrategy.name}")
                return result.data
            }
            is PassportResult.Error -> {
                logger.w("${sfidStrategy.name} failed: ${result.error.message}")
            }
        }
        
        // All strategies failed
        throw Exception(
            "Failed to read DG1 using all available strategies. " +
            "This might indicate:\n" +
            "1. BAC authentication did not complete successfully\n" +
            "2. The card uses a non-standard file structure\n" +
            "3. The card chip may be damaged\n\n" +
            "Please verify the MRZ data and try again."
        )
    }
    
    /**
     * Clean up resources
     */
    fun cleanup() {
        logger.d("Cleaning up resources...")
        
        try {
            authenticator?.close()
            connectionManager?.disconnect()
        } catch (e: Exception) {
            logger.e("Error during cleanup", e)
        } finally {
            authenticator = null
            connectionManager = null
        }
        
        logger.d("Cleanup complete")
    }
    
    /**
     * Check if connection is still valid
     */
    fun isConnectionValid(): Boolean {
        return connectionManager?.isConnectionValid() == true
    }
    
    /**
     * Get chip information from current connection
     */
    fun getChipInfo(): ChipInfo? {
        return connectionManager?.getChipInfo()
    }
    
    private class Logger(private val tag: String) {
        fun d(message: String) = Log.d(tag, message)
        fun w(message: String) = Log.w(tag, message)
        fun e(message: String, throwable: Throwable) = Log.e(tag, message, throwable)
    }
}

