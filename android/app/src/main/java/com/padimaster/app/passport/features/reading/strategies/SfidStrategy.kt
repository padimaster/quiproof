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
 * SFID (Short File Identifier) strategy
 * 
 * Some eID cards use Short File Identifiers instead of full File Identifiers.
 * This allows reading files without SELECT FILE command.
 */
class SfidStrategy(
    private val isoDep: IsoDep
) : ReadingStrategy {
    
    private val logger = Logger("SfidStrategy")
    private val reader = NfcTagReader(isoDep)
    
    override val name: String = "SFID (Short File Identifier)"
    
    // SFIDs to try
    private val sfidsToTry = listOf(
        ApduConstants.SFID.DG1,      // 0x01
        ApduConstants.SFID.EF_COM,   // 0x1E
        ApduConstants.SFID.DG2       // 0x02
    )
    
    override fun readDG1(): PassportResult<MrzData> {
        logger.d("Attempting to read DG1 using SFID method...")
        
        for (sfid in sfidsToTry) {
            logger.d("Trying SFID 0x${String.format("%02X", sfid)}...")
            
            when (val readResult = reader.readFileInChunks()) {
                is PassportResult.Success -> {
                    val fileData = readResult.data
                    logger.d("✓ File data read using SFID (${fileData.size} bytes)")
                    
                    // Try to parse as DG1
                    val parseResult = parseDG1(fileData, sfid)
                    if (parseResult is PassportResult.Success) {
                        return parseResult
                    }
                }
                is PassportResult.Error -> {
                    logger.d("Failed to read with SFID 0x${String.format("%02X", sfid)}")
                }
            }
        }
        
        return PassportResult.Error(
            PassportError.ReadError(
                message = "Failed to read DG1 using SFID method with all SFIDs",
                phase = "DG1_sfid"
            )
        )
    }
    
    private fun parseDG1(data: ByteArray, sfid: Int): PassportResult<MrzData> {
        return try {
            val inputStream = ByteArrayInputStream(data)
            val dg1File = DG1File(inputStream)
            val mrzInfo = dg1File.mrzInfo
            
            logger.d("✓ DG1 parsed successfully from SFID 0x${String.format("%02X", sfid)}")
            
            PassportResult.Success(mrzInfo.toDomain())
            
        } catch (e: Exception) {
            logger.d("SFID 0x${String.format("%02X", sfid)} is not a valid DG1 file: ${e.message}")
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "SFID 0x${String.format("%02X", sfid)} is not a valid DG1 file",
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

