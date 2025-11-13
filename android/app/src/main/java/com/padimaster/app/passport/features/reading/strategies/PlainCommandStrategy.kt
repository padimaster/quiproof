package com.padimaster.app.passport.features.reading.strategies

import android.nfc.tech.IsoDep
import android.util.Log
import com.padimaster.app.passport.core.constants.ApduConstants
import com.padimaster.app.passport.core.nfc.NfcTagReader
import com.padimaster.app.passport.domain.models.MrzData
import com.padimaster.app.passport.domain.models.PassportError
import com.padimaster.app.passport.domain.models.PassportResult
import org.jmrtd.lds.icao.DG1File
import org.jmrtd.lds.icao.MRZInfo
import java.io.ByteArrayInputStream

/**
 * Plain command strategy for eID cards that don't use secure messaging
 * 
 * Some eID cards (like Ecuadorian eID) complete BAC but don't establish
 * secure messaging. They require plain SELECT FILE + READ BINARY commands.
 * 
 * This strategy tries multiple file IDs and P2 values according to ICAO 9303.
 */
class PlainCommandStrategy(
    private val isoDep: IsoDep
) : ReadingStrategy {
    
    private val logger = Logger("PlainCommandStrategy")
    private val reader = NfcTagReader(isoDep)
    
    override val name: String = "Plain Commands (No Secure Messaging)"
    
    // File IDs to try (ICAO 9303 standard)
    private val fileIdsToTry = listOf(
        ApduConstants.FileId.DG1,      // 0x0101 - Standard DG1
        ApduConstants.FileId.EF_COM,   // 0x011E - Common data elements
        ApduConstants.FileId.DG2       // 0x0102 - Alternative location
    )
    
    // P2 values to try for SELECT FILE
    private val p2ValuesToTry = listOf(
        ApduConstants.P2_SELECT.FIRST_OR_ONLY,  // 0x0C
        ApduConstants.P2_SELECT.RETURN_FCI,      // 0x04
        ApduConstants.P2_SELECT.NO_DATA          // 0x00
    )
    
    override fun readDG1(): PassportResult<MrzData> {
        logger.d("Attempting to read DG1 using plain commands...")
        
        // Try selecting Master File first (required by some eID cards)
        selectMasterFile()
        
        // Try different file IDs and P2 values
        for (fileId in fileIdsToTry) {
            for (p2 in p2ValuesToTry) {
                val result = tryReadFile(fileId, p2)
                if (result is PassportResult.Success) {
                    return result
                }
            }
        }
        
        // If all attempts failed, return error
        return PassportResult.Error(
            PassportError.ReadError(
                message = "Failed to read DG1 using plain commands with all file IDs and P2 values",
                phase = "DG1_plain_commands"
            )
        )
    }
    
    /**
     * Try selecting Master File (some eID cards require this)
     */
    private fun selectMasterFile() {
        logger.d("Selecting Master File (0x3F00)...")
        
        when (val result = reader.selectFile(ApduConstants.FileId.MASTER_FILE)) {
            is PassportResult.Success -> {
                if (result.data.statusWord.isSuccess) {
                    logger.d("✓ Master File selected")
                } else {
                    logger.d("Master File selection returned ${result.data.statusWord.hex}, continuing anyway")
                }
            }
            is PassportResult.Error -> {
                logger.d("Master File selection failed, continuing anyway")
            }
        }
    }
    
    /**
     * Try reading a file with specific parameters
     */
    private fun tryReadFile(fileId: ByteArray, p2: Byte): PassportResult<MrzData> {
        val fileIdHex = fileId.joinToString("") { String.format("%02X", it) }
        logger.d("Trying file 0x$fileIdHex with P2=0x${String.format("%02X", p2)}...")
        
        // Try with and without Le
        val attempts = listOf(false, true)
        
        for (includeLe in attempts) {
            when (val selectResult = reader.selectFile(fileId, p2, includeLe)) {
                is PassportResult.Success -> {
                    if (selectResult.data.statusWord.isSuccess) {
                        logger.d("✓ File selected successfully")
                        
                        // Read the file
                        return when (val readResult = reader.readFileInChunks()) {
                            is PassportResult.Success -> {
                                val fileData = readResult.data
                                logger.d("✓ File data read (${fileData.size} bytes)")
                                
                                // Try to parse as DG1
                                parseDG1(fileData, fileIdHex)
                            }
                            is PassportResult.Error -> {
                                logger.d("Failed to read file data")
                                readResult
                            }
                        }
                    }
                }
                is PassportResult.Error -> {
                    // Try next attempt
                }
            }
        }
        
        return PassportResult.Error(
            PassportError.ReadError(
                message = "Failed to select file 0x$fileIdHex",
                phase = "select_file"
            )
        )
    }
    
    /**
     * Parse byte array as DG1 file
     */
    private fun parseDG1(data: ByteArray, fileIdHex: String): PassportResult<MrzData> {
        return try {
            val inputStream = ByteArrayInputStream(data)
            val dg1File = DG1File(inputStream)
            val mrzInfo = dg1File.mrzInfo
            
            logger.d("✓ DG1 parsed successfully from file 0x$fileIdHex")
            
            PassportResult.Success(mrzInfo.toDomain())
            
        } catch (e: Exception) {
            logger.d("File 0x$fileIdHex is not a valid DG1 file: ${e.message}")
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "File 0x$fileIdHex is not a valid DG1 file",
                    phase = "parse_dg1",
                    cause = e
                )
            )
        }
    }
    
    private fun MRZInfo.toDomain(): MrzData {
        return MrzData(
            documentCode = this.documentCode ?: "",
            issuingState = this.issuingState ?: "",
            documentNumber = this.documentNumber ?: "",
            dateOfBirth = this.dateOfBirth ?: "",
            gender = this.gender?.toString() ?: "",
            dateOfExpiry = this.dateOfExpiry ?: "",
            nationality = this.nationality ?: "",
            primaryIdentifier = this.primaryIdentifier ?: "",
            secondaryIdentifier = this.secondaryIdentifier ?: "",
            rawMrz = this.toString()
        )
    }
    
    private class Logger(private val tag: String) {
        fun d(message: String) = Log.d(tag, message)
    }
}

