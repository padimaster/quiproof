package com.padimaster.app.passport.features.reading

import android.util.Log
import com.padimaster.app.passport.domain.models.*
import org.jmrtd.PassportService
import org.jmrtd.lds.SODFile
import org.jmrtd.lds.icao.DG1File
import org.jmrtd.lds.icao.MRZInfo

/**
 * Reads data groups from passport using authenticated PassportService
 * 
 * Responsibilities:
 * - Read DG1 (MRZ data)
 * - Read SOD (Security Object)
 * - Parse and convert to domain models
 */
class DataGroupReader(
    private val service: PassportService
) {
    private val logger = Logger("DataGroupReader")
    
    /**
     * Read DG1 (MRZ data) using standard method
     */
    fun readDG1(): PassportResult<MrzData> {
        return try {
            logger.d("Reading DG1 (MRZ data)...")
            
            val dg1In = service.getInputStream(PassportService.EF_DG1)
            val dg1File = DG1File(dg1In)
            val mrzInfo = dg1File.mrzInfo
            
            logger.d("✓ DG1 read successfully")
            logMrzInfo(mrzInfo)
            
            PassportResult.Success(mrzInfo.toDomain())
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.e("Failed to read DG1: $errorMsg", e)
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read DG1 (MRZ data): $errorMsg",
                    phase = "DG1",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Read SOD (Security Object Document)
     */
    fun readSOD(): PassportResult<SecurityObjectData> {
        return try {
            logger.d("Reading SOD (Security Object)...")
            
            val sodIn = service.getInputStream(PassportService.EF_SOD)
            val sodFile = SODFile(sodIn)
            
            logger.d("✓ SOD read successfully")
            logger.d("Digest Algorithm: ${sodFile.digestAlgorithm}")
            logger.d("Signature Algorithm: ${sodFile.docSigningCertificate.sigAlgName}")
            
            PassportResult.Success(sodFile.toDomain())
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.e("Failed to read SOD: $errorMsg", e)
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read SOD (Security Object): $errorMsg",
                    phase = "SOD",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Read EF_COM (Common Data Elements)
     * This file lists which data groups are available
     */
    fun readEFCOM(): PassportResult<ByteArray> {
        return try {
            logger.d("Reading EF_COM...")
            
            val comIn = service.getInputStream(PassportService.EF_COM)
            val comBytes = comIn.readBytes()
            comIn.close()
            
            logger.d("✓ EF_COM read successfully (${comBytes.size} bytes)")
            
            PassportResult.Success(comBytes)
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.w("Could not read EF_COM: $errorMsg")
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read EF_COM: $errorMsg",
                    phase = "EF_COM",
                    cause = e
                )
            )
        }
    }
    
    private fun logMrzInfo(mrzInfo: MRZInfo) {
        logger.d("Document Code: ${mrzInfo.documentCode}")
        logger.d("Issuing State: ${mrzInfo.issuingState}")
        logger.d("Primary Identifier: ${mrzInfo.primaryIdentifier}")
        logger.d("Secondary Identifier: ${mrzInfo.secondaryIdentifier}")
        logger.d("Date of Birth: ${mrzInfo.dateOfBirth}")
        logger.d("Gender: ${mrzInfo.gender}")
        logger.d("Date of Expiry: ${mrzInfo.dateOfExpiry}")
        logger.d("Nationality: ${mrzInfo.nationality}")
        logger.d("Document Number: ${mrzInfo.documentNumber}")
    }
    
    private class Logger(private val tag: String) {
        fun d(message: String) = Log.d(tag, message)
        fun w(message: String) = Log.w(tag, message)
        fun e(message: String, throwable: Throwable) = Log.e(tag, message, throwable)
    }
}

/**
 * Extension functions to convert JMRTD models to domain models
 */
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

private fun SODFile.toDomain(): SecurityObjectData {
    return SecurityObjectData(
        signatureAlgorithm = this.docSigningCertificate.sigAlgName,
        digestAlgorithm = this.digestAlgorithm,
        certificate = android.util.Base64.encodeToString(
            this.docSigningCertificate.encoded,
            android.util.Base64.NO_WRAP
        )
    )
}

