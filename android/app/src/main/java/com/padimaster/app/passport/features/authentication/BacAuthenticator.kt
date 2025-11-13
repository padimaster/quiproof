package com.padimaster.app.passport.features.authentication

import android.nfc.tech.IsoDep
import android.util.Log
import com.padimaster.app.passport.domain.models.*
import net.sf.scuba.smartcards.CardService
import org.jmrtd.BACKey
import org.jmrtd.BACKeySpec
import org.jmrtd.PassportService

/**
 * Handles BAC (Basic Access Control) authentication
 * 
 * Responsibilities:
 * - Perform BAC authentication
 * - Verify authentication success
 * - Create and manage PassportService
 */
class BacAuthenticator(
    private val isoDep: IsoDep
) {
    private val logger = Logger("BacAuthenticator")
    private var passportService: PassportService? = null
    private var cardService: CardService? = null
    
    /**
     * Perform authentication (PACE or BAC)
     * Follows the pattern from the reference implementation
     */
    fun authenticate(credentials: BacCredentials): PassportResult<PassportService> {
        return try {
            logger.d("Starting authentication")
            logger.d("Document Number: '${credentials.documentNumber}' (length: ${credentials.documentNumber.length})")
            logger.d("DOB (YYMMDD): '${credentials.dateOfBirth}' (length: ${credentials.dateOfBirth.length})")
            logger.d("DOE (YYMMDD): '${credentials.dateOfExpiry}' (length: ${credentials.dateOfExpiry.length})")
            
            // Validate credentials
            when (val validation = credentials.validate()) {
                is ValidationResult.Valid -> {
                    // Continue
                }
                is ValidationResult.Invalid -> {
                    return PassportResult.Error(
                        PassportError.ValidationError(
                            message = "Invalid BAC credentials",
                            errors = validation.errors
                        )
                    )
                }
            }
            
            // Create CardService (with retry logic for reliability)
            val cardSvc = try {
                CardService.getInstance(isoDep)
            } catch (e: Exception) {
                logger.e("Failed to get CardService instance", e)
                throw e
            }
            
            try {
                cardSvc.open()
            } catch (e: Exception) {
                logger.w("Failed to open CardService on first attempt, retrying...", e)
                isoDep.close()
                Thread.sleep(500)
                isoDep.connect()
                cardSvc.open()
            }
            
            cardService = cardSvc
            logger.d("CardService opened")
            
            // Create PassportService with increased limits for better compatibility
            val service = PassportService(
                cardSvc,
                PassportService.NORMAL_MAX_TRANCEIVE_LENGTH * 2,
                PassportService.DEFAULT_MAX_BLOCKSIZE * 2,
                false,
                false
            )
            service.open()
            passportService = service
            logger.d("PassportService opened")
            
            // Try PACE first (if supported by the card)
            var paceSucceeded = false
            try {
                logger.d("Checking for PACE support...")
                val cardAccessFile = org.jmrtd.lds.CardAccessFile(
                    service.getInputStream(PassportService.EF_CARD_ACCESS)
                )
                logger.d("CardAccessFile found, checking for PACE...")
                
                val securityInfos = cardAccessFile.securityInfos
                for (securityInfo in securityInfos) {
                    if (securityInfo is org.jmrtd.lds.PACEInfo) {
                        logger.d("PACE supported, attempting PACE authentication...")
                        
                        // Create PACE key from BAC credentials (MRZ key)
                        val bacKey: BACKeySpec = BACKey(
                            credentials.documentNumber,
                            credentials.dateOfBirth,
                            credentials.dateOfExpiry
                        )
                        val paceKey = org.jmrtd.PACEKeySpec.createMRZKey(bacKey)
                        
                        service.doPACE(
                            paceKey,
                            securityInfo.objectIdentifier,
                            org.jmrtd.lds.PACEInfo.toParameterSpec(securityInfo.parameterId),
                            null
                        )
                        
                        logger.d("✓ PACE authentication succeeded")
                        paceSucceeded = true
                        break // Stop after first successful PACE
                    }
                }
            } catch (e: Exception) {
                logger.w("PACE not available or failed: ${e.message}")
                // Continue to BAC fallback
            }
            
            // If PACE failed or not supported, try BAC
            var bacSucceeded = false
            if (!paceSucceeded) {
                logger.d("Attempting BAC authentication...")
                
                // Create BAC key
                val bacKey: BACKeySpec = BACKey(
                    credentials.documentNumber,
                    credentials.dateOfBirth,
                    credentials.dateOfExpiry
                )
                
                // Try to read EF_COM first (if readable, BAC might not be needed)
                try {
                    logger.d("Checking if EF_COM is readable without BAC...")
                    service.getInputStream(PassportService.EF_COM).read()
                    logger.d("✓ EF_COM readable without BAC")
                    bacSucceeded = true
                } catch (e: Exception) {
                    logger.d("EF_COM not readable, performing BAC...")
                    
                    // Perform BAC with retry logic
                    var attempts = 0
                    val maxAttempts = 3
                    
                    while (!bacSucceeded && attempts < maxAttempts) {
                        attempts++
                        try {
                            logger.d("BAC attempt $attempts of $maxAttempts")
                            if (attempts > 1) Thread.sleep(500)
                            
                            service.doBAC(bacKey)
                            logger.d("✓ BAC authentication succeeded on attempt $attempts")
                            bacSucceeded = true
                        } catch (bacEx: Exception) {
                            val errMsg = bacEx.message ?: ""
                            logger.e("BAC attempt $attempts failed: $errMsg", bacEx)
                            
                            if (attempts == maxAttempts) {
                                throw bacEx
                            }
                        }
                    }
                }
            }
            
            // Ensure we have established authentication
            if (!paceSucceeded && !bacSucceeded) {
                throw Exception("Neither PACE nor BAC authentication succeeded")
            }
            
            logger.d("Authentication established (PACE: $paceSucceeded, BAC: $bacSucceeded)")
            
            // Select applet AFTER authentication with secure messaging
            try {
                logger.d("Selecting applet after authentication...")
                service.sendSelectApplet(true) // true = use secure messaging
                logger.d("✓ Applet selected with secure messaging")
            } catch (e: Exception) {
                val msg = e.message ?: ""
                // Some cards return 6982 after successful auth - this is OK
                if (msg.contains("6982") || msg.contains("SECURITY STATUS NOT SATISFIED", ignoreCase = true)) {
                    logger.w("Select applet returned 6982 (normal for some cards after auth)")
                } else {
                    throw e
                }
            }
            
            PassportResult.Success(service)
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.e("Authentication failed: $errorMsg", e)
            
            // Parse specific errors
            val error = when {
                errorMsg.contains("SECURITY STATUS NOT SATISFIED", ignoreCase = true) ||
                errorMsg.contains("6982", ignoreCase = true) -> {
                    PassportError.AuthenticationError(
                        message = "Invalid passport credentials. Please verify document number, date of birth, and date of expiry.",
                        cause = e
                    )
                }
                errorMsg.contains("MUTUAL AUTH", ignoreCase = true) -> {
                    PassportError.AuthenticationError(
                        message = "Mutual authentication failed. Please ensure passport is still on the phone and credentials are correct.",
                        cause = e
                    )
                }
                else -> {
                    PassportError.AuthenticationError(
                        message = "Authentication failed: $errorMsg",
                        cause = e
                    )
                }
            }
            
            PassportResult.Error(error)
        }
    }
    
    
    /**
     * Get the authenticated PassportService
     */
    fun getPassportService(): PassportService? = passportService
    
    /**
     * Close services
     */
    fun close() {
        try {
            passportService?.close()
            cardService?.close()
            logger.d("Services closed")
        } catch (e: Exception) {
            logger.e("Error closing services", e)
        } finally {
            passportService = null
            cardService = null
        }
    }
    
    private class Logger(private val tag: String) {
        fun d(message: String) = Log.d(tag, message)
        fun w(message: String) = Log.w(tag, message)
        fun w(message: String, throwable: Throwable) = Log.w(tag, message, throwable)
        fun e(message: String, throwable: Throwable) = Log.e(tag, message, throwable)
    }
}

