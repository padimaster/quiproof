package com.padimaster.app.passport.features.reading

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.Log
import com.padimaster.app.passport.domain.models.*
import org.jmrtd.PassportService
import org.jmrtd.lds.SODFile
import org.jmrtd.lds.icao.DG1File
import org.jmrtd.lds.icao.DG2File
import org.jmrtd.lds.icao.MRZInfo
import org.jmrtd.lds.iso19794.FaceImageInfo
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream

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
     * Read DG2 (Facial biometric data)
     */
    fun readDG2(): PassportResult<PhotoData> {
        return try {
            logger.d("Reading DG2 (Photo data)...")
            
            val dg2In = service.getInputStream(PassportService.EF_DG2)
            val dg2File = DG2File(dg2In)
            
            logger.d("✓ DG2 read successfully")
            
            // Extract all face image info
            val allFaceImageInfo = mutableListOf<FaceImageInfo>()
            dg2File.faceInfos.forEach { faceInfo ->
                allFaceImageInfo.addAll(faceInfo.faceImageInfos)
            }
            
            if (allFaceImageInfo.isEmpty()) {
                throw Exception("No face images found in DG2")
            }
            
            // Use the first face image
            val faceImageInfo = allFaceImageInfo.first()
            val imageLength = faceImageInfo.imageLength
            val mimeType = faceImageInfo.mimeType ?: "image/jpeg"
            
            logger.d("Image MIME type: $mimeType")
            logger.d("Image length: $imageLength bytes")
            
            // Read image data
            val dataInputStream = DataInputStream(faceImageInfo.imageInputStream)
            val imageBuffer = ByteArray(imageLength)
            dataInputStream.readFully(imageBuffer, 0, imageLength)
            
            // Decode image to get dimensions
            val bitmap = BitmapFactory.decodeByteArray(imageBuffer, 0, imageLength)
            if (bitmap == null) {
                throw Exception("Failed to decode passport photo")
            }
            
            val width = bitmap.width
            val height = bitmap.height
            
            logger.d("✓ Photo decoded: ${width}x${height}")
            
            // Convert to base64
            val base64Image = Base64.encodeToString(imageBuffer, Base64.NO_WRAP)
            
            // Clean up bitmap
            bitmap.recycle()
            
            PassportResult.Success(
                PhotoData(
                    base64 = base64Image,
                    mimeType = mimeType,
                    width = width,
                    height = height
                )
            )
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.e("Failed to read DG2: $errorMsg", e)
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read DG2 (Photo): $errorMsg",
                    phase = "DG2",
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

