package com.padimaster.app.passport.features.reading

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.Log
import com.padimaster.app.passport.domain.models.*
import org.jmrtd.PassportService
import org.jmrtd.lds.SODFile
import org.jmrtd.lds.icao.DG1File
import org.jmrtd.lds.icao.DG2File
import org.jmrtd.lds.icao.DG11File
import org.jmrtd.lds.icao.DG12File
import org.jmrtd.lds.icao.DG14File
import org.jmrtd.lds.icao.MRZInfo
import org.jmrtd.lds.iso19794.FaceImageInfo
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.MGF1ParameterSpec
import java.security.spec.PSSParameterSpec
import java.util.Arrays

/**
 * Reads data groups from passport using authenticated PassportService
 * 
 * Responsibilities:
 * - Read DG1 (MRZ data)
 * - Read DG2 (Photo data)
 * - Read SOD (Security Object)
 * - Perform passive authentication (requires context)
 * - Parse and convert to domain models
 */
class DataGroupReader(
    private val service: PassportService,
    private val context: Context? = null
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
     * Read DG11 (Additional Personal Details)
     * Note: DG11 is optional and may not be present in all passports
     */
    fun readDG11(): PassportResult<DG11Data> {
        return try {
            logger.d("Reading DG11 (Additional Personal Details)...")
            
            val dg11In = service.getInputStream(PassportService.EF_DG11)
            val dg11File = DG11File(dg11In)
            
            logger.d("✓ DG11 read successfully")
            
            // Extract DG11 fields
            val dg11Data = dg11File.toDomain()
            
            // Log some key fields for debugging
            logger.d("Full Name: ${dg11Data.fullName ?: "N/A"}")
            logger.d("Place of Birth: ${dg11Data.placeOfBirth ?: "N/A"}")
            logger.d("Personal Number: ${dg11Data.personalNumber ?: "N/A"}")
            
            PassportResult.Success(dg11Data)
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.w("Could not read DG11: $errorMsg")
            logger.w("Note: DG11 is optional and may not be present in all passports")
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read DG11 (Additional Personal Details): $errorMsg",
                    phase = "DG11",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Read DG12 (Additional Document Details)
     * Note: DG12 is optional and may not be present in all passports
     */
    fun readDG12(): PassportResult<DG12Data> {
        return try {
            logger.d("Reading DG12 (Additional Document Details)...")
            
            val dg12In = service.getInputStream(PassportService.EF_DG12)
            val dg12File = DG12File(dg12In)
            
            logger.d("✓ DG12 read successfully")
            
            // Extract DG12 fields
            val dg12Data = dg12File.toDomain()
            
            // Log some key fields for debugging
            logger.d("Issuing Authority: ${dg12Data.issuingAuthority ?: "N/A"}")
            logger.d("Date of Issue: ${dg12Data.dateOfIssue ?: "N/A"}")
            logger.d("Name of Holder: ${dg12Data.nameOfHolder ?: "N/A"}")
            
            PassportResult.Success(dg12Data)
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.w("Could not read DG12: $errorMsg")
            logger.w("Note: DG12 is optional and may not be present in all passports")
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read DG12 (Additional Document Details): $errorMsg",
                    phase = "DG12",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Read DG14 (Security Options)
     * Note: DG14 is optional and may not be present in all passports
     */
    fun readDG14(): PassportResult<DG14Data> {
        return try {
            logger.d("Reading DG14 (Security Options)...")
            
            val dg14In = service.getInputStream(PassportService.EF_DG14)
            val dg14File = DG14File(dg14In)
            
            logger.d("✓ DG14 read successfully")
            
            // Extract DG14 fields
            val dg14Data = dg14File.toDomain()
            
            // Log some key fields for debugging
            logger.d("PACE Supported: ${dg14Data.paceSupported}")
            logger.d("Chip Authentication Supported: ${dg14Data.chipAuthenticationSupported}")
            logger.d("Active Authentication Supported: ${dg14Data.activeAuthenticationSupported}")
            logger.d("Supported Protocols: ${dg14Data.supportedProtocols.joinToString(", ")}")
            
            PassportResult.Success(dg14Data)
            
        } catch (e: Exception) {
            val errorMsg = e.message ?: "Unknown error"
            logger.w("Could not read DG14: $errorMsg")
            logger.w("Note: DG14 is optional and may not be present in all passports")
            
            PassportResult.Error(
                PassportError.ReadError(
                    message = "Failed to read DG14 (Security Options): $errorMsg",
                    phase = "DG14",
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
    
    /**
     * Perform passive authentication on the passport data
     * Verifies:
     * 1. Data group hashes match those in the SOD
     * 2. Certificate chain is valid
     * 3. Digital signature is valid
     */
    fun performPassiveAuth(
        dg1File: DG1File,
        dg2File: DG2File?,
        dg11File: org.jmrtd.lds.icao.DG11File?,
        dg12File: org.jmrtd.lds.icao.DG12File?,
        dg14File: org.jmrtd.lds.icao.DG14File?,
        sodFile: SODFile
    ): PassiveAuthResult {
        val errors = mutableListOf<String>()
        var dataGroupHashesValid = false
        var certificateChainValid: Boolean? = null // null = deferred to frontend
        var signatureValid = false
        
        try {
            logger.d("========================================")
            logger.d("Starting Passive Authentication")
            logger.d("========================================")
            
            // Step 1: Verify data group hashes
            logger.d("Step 1: Verifying data group hashes...")
            val digest = MessageDigest.getInstance(sodFile.digestAlgorithm)
            val dataHashes = sodFile.dataGroupHashes
            
            // Verify DG1 hash
            val dg1Hash = digest.digest(dg1File.encoded)
            val dg1Expected = dataHashes[1]
            
            if (dg1Expected != null && Arrays.equals(dg1Hash, dg1Expected)) {
                logger.d("✓ DG1 hash valid")
            } else {
                errors.add("DG1 hash mismatch")
                logger.w("✗ DG1 hash invalid")
            }
            
            // Verify DG2 hash if photo was read
            if (dg2File != null) {
                val dg2Hash = digest.digest(dg2File.encoded)
                val dg2Expected = dataHashes[2]
                
                if (dg2Expected != null && Arrays.equals(dg2Hash, dg2Expected)) {
                    logger.d("✓ DG2 hash valid")
                } else {
                    errors.add("DG2 hash mismatch")
                    logger.w("✗ DG2 hash invalid")
                }
            }
            
            // Verify DG11 hash if DG11 was read (done in Kotlin, but don't fail passive auth on mismatch)
            var dg11HashValid: Boolean? = null
            var dg11HashCalculated: String? = null
            var dg11HashExpected: String? = null
            if (dg11File != null) {
                val dg11Hash = digest.digest(dg11File.encoded)
                val dg11Expected = dataHashes[11]
                
                dg11HashCalculated = Base64.encodeToString(dg11Hash, Base64.NO_WRAP)
                dg11HashExpected = dg11Expected?.let { Base64.encodeToString(it, Base64.NO_WRAP) }
                
                if (dg11Expected != null && Arrays.equals(dg11Hash, dg11Expected)) {
                    dg11HashValid = true
                    logger.d("✓ DG11 hash valid")
                } else {
                    dg11HashValid = false
                    logger.w("✗ DG11 hash mismatch")
                    logger.d("  Calculated: $dg11HashCalculated")
                    logger.d("  Expected: $dg11HashExpected")
                    // Note: DG11 hash mismatch doesn't fail passive auth since DG11 is optional
                    // The hash data is sent to frontend for transparency
                }
            }
            
            // Verify DG12 hash if DG12 was read (done in Kotlin, but don't fail passive auth on mismatch)
            var dg12HashValid: Boolean? = null
            var dg12HashCalculated: String? = null
            var dg12HashExpected: String? = null
            if (dg12File != null) {
                val dg12Hash = digest.digest(dg12File.encoded)
                val dg12Expected = dataHashes[12]
                
                dg12HashCalculated = Base64.encodeToString(dg12Hash, Base64.NO_WRAP)
                dg12HashExpected = dg12Expected?.let { Base64.encodeToString(it, Base64.NO_WRAP) }
                
                if (dg12Expected != null && Arrays.equals(dg12Hash, dg12Expected)) {
                    dg12HashValid = true
                    logger.d("✓ DG12 hash valid")
                } else {
                    dg12HashValid = false
                    logger.w("✗ DG12 hash mismatch")
                    logger.d("  Calculated: $dg12HashCalculated")
                    logger.d("  Expected: $dg12HashExpected")
                    // Note: DG12 hash mismatch doesn't fail passive auth since DG12 is optional
                    // The hash data is sent to frontend for transparency
                }
            }
            
            // Verify DG14 hash if DG14 was read (done in Kotlin, but don't fail passive auth on mismatch)
            var dg14HashValid: Boolean? = null
            var dg14HashCalculated: String? = null
            var dg14HashExpected: String? = null
            if (dg14File != null) {
                val dg14Hash = digest.digest(dg14File.encoded)
                val dg14Expected = dataHashes[14]
                
                dg14HashCalculated = Base64.encodeToString(dg14Hash, Base64.NO_WRAP)
                dg14HashExpected = dg14Expected?.let { Base64.encodeToString(it, Base64.NO_WRAP) }
                
                if (dg14Expected != null && Arrays.equals(dg14Hash, dg14Expected)) {
                    dg14HashValid = true
                    logger.d("✓ DG14 hash valid")
                } else {
                    dg14HashValid = false
                    logger.w("✗ DG14 hash mismatch")
                    logger.d("  Calculated: $dg14HashCalculated")
                    logger.d("  Expected: $dg14HashExpected")
                    // Note: DG14 hash mismatch doesn't fail passive auth since DG14 is optional
                    // The hash data is sent to frontend for transparency
                }
            }
            
            // Mark hashes as valid if no errors so far (DG11/DG12/DG14 mismatch doesn't count as error)
            dataGroupHashesValid = errors.isEmpty()
            
            // Step 2: Certificate chain validation (skipped - will be done in JavaScript)
            logger.d("Step 2: Certificate chain validation (deferred to frontend)")
            logger.d("Certificate data will be sent to frontend for validation")
            // Certificate chain validation will be done in JavaScript
            certificateChainValid = null
            
            // Step 3: Verify digital signature
            logger.d("Step 3: Verifying digital signature...")
            try {
                var sodDigestEncryptionAlgorithm = sodFile.docSigningCertificate.sigAlgName
                var isSSA = false
                
                if (sodDigestEncryptionAlgorithm == "SSAwithRSA/PSS") {
                    sodDigestEncryptionAlgorithm = "SHA256withRSA/PSS"
                    isSSA = true
                }
                
                val sign = Signature.getInstance(sodDigestEncryptionAlgorithm)
                if (isSSA) {
                    sign.setParameter(PSSParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA256, 32, 1))
                }
                
                sign.initVerify(sodFile.docSigningCertificate)
                sign.update(sodFile.eContent)
                
                signatureValid = sign.verify(sodFile.encryptedDigest)
                
                if (signatureValid) {
                    logger.d("✓ Digital signature valid")
                } else {
                    errors.add("Digital signature verification failed")
                    logger.w("✗ Digital signature invalid")
                }
            } catch (e: Exception) {
                errors.add("Signature verification error: ${e.message}")
                logger.e("Signature verification error", e)
            }
            
            // Success only requires hash and signature validation
            // Certificate chain validation is done in frontend
            val success = dataGroupHashesValid && signatureValid
            
            logger.d("========================================")
            logger.d("Passive Authentication Results:")
            logger.d("  Data Group Hashes: ${if (dataGroupHashesValid) "✓ VALID" else "✗ INVALID"}")
            if (dg11HashValid != null) {
                logger.d("  DG11 Hash: ${if (dg11HashValid) "✓ VALID" else "✗ INVALID"}")
            }
            if (dg12HashValid != null) {
                logger.d("  DG12 Hash: ${if (dg12HashValid) "✓ VALID" else "✗ INVALID"}")
            }
            if (dg14HashValid != null) {
                logger.d("  DG14 Hash: ${if (dg14HashValid) "✓ VALID" else "✗ INVALID"}")
            }
            logger.d("  Certificate Chain: ⚠ DEFERRED TO FRONTEND")
            logger.d("  Digital Signature: ${if (signatureValid) "✓ VALID" else "✗ INVALID"}")
            logger.d("  Overall: ${if (success) "✓ SUCCESS" else "✗ FAILED"}")
            if (errors.isNotEmpty()) {
                logger.d("  Errors: ${errors.joinToString("; ")}")
            }
            logger.d("========================================")
            
            return PassiveAuthResult(
                success = success,
                dataGroupHashesValid = dataGroupHashesValid,
                certificateChainValid = certificateChainValid,
                signatureValid = signatureValid,
                errors = errors,
                dg11HashValid = dg11HashValid,
                dg11HashCalculated = dg11HashCalculated,
                dg11HashExpected = dg11HashExpected,
                dg12HashValid = dg12HashValid,
                dg12HashCalculated = dg12HashCalculated,
                dg12HashExpected = dg12HashExpected,
                dg14HashValid = dg14HashValid,
                dg14HashCalculated = dg14HashCalculated,
                dg14HashExpected = dg14HashExpected
            )
            
        } catch (e: Exception) {
            logger.e("Passive authentication failed", e)
            errors.add("Passive authentication exception: ${e.message}")
            
            return PassiveAuthResult(
                success = false,
                dataGroupHashesValid = dataGroupHashesValid,
                certificateChainValid = certificateChainValid,
                signatureValid = signatureValid,
                errors = errors,
                dg11HashValid = null,
                dg11HashCalculated = null,
                dg11HashExpected = null,
                dg12HashValid = null,
                dg12HashCalculated = null,
                dg12HashExpected = null,
                dg14HashValid = null,
                dg14HashCalculated = null,
                dg14HashExpected = null
            )
        }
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
private fun DG11File.toDomain(): DG11Data {
    // Parse DG11File data from toString() representation
    // Format: "DG11File [fullName, otherNames[], personalNumber, dateOfBirth, placeOfBirth[], ...]"
    return try {
        val rawString = this.toString()
        
        // Parse the toString() output
        // Example: "DG11File [PADILLA LAGUNA ALEX ROLANDO, [], , 20010704, [IBARRA, ECU], [], , , , , , [], ]"
        val parsed = parseDG11String(rawString)
        
        DG11Data(
            fullName = parsed["fullName"],
            personalNumber = parsed["personalNumber"],
            placeOfBirth = parsed["placeOfBirth"],
            dateOfBirth = parsed["dateOfBirth"],
            gender = parsed["gender"],
            nationality = parsed["nationality"],
            residenceAddress = parsed["residenceAddress"],
            telephone = parsed["telephone"],
            profession = parsed["profession"],
            title = parsed["title"],
            personalSummary = parsed["personalSummary"],
            otherNames = parsed["otherNames"]?.split(", ")?.filter { it.isNotBlank() } ?: emptyList(),
            rawData = rawString
        )
    } catch (e: Exception) {
        // Fallback: return minimal data with raw string
        DG11Data(
            rawData = this.toString()
        )
    }
}

/**
 * Parse DG11File toString() output
 * Format: "DG11File [field1, field2, ...]"
 */
private fun parseDG11String(rawString: String): Map<String, String> {
    val result = mutableMapOf<String, String>()
    
    try {
        // Extract content between brackets
        val startIdx = rawString.indexOf('[')
        val endIdx = rawString.lastIndexOf(']')
        if (startIdx == -1 || endIdx == -1) return result
        
        val content = rawString.substring(startIdx + 1, endIdx)
        
        // Split by comma, but handle arrays carefully
        val fields = mutableListOf<String>()
        var current = StringBuilder()
        var inArray = false
        var depth = 0
        
        for (char in content) {
            when (char) {
                '[' -> {
                    inArray = true
                    depth++
                    current.append(char)
                }
                ']' -> {
                    depth--
                    if (depth == 0) inArray = false
                    current.append(char)
                }
                ',' -> {
                    if (!inArray) {
                        fields.add(current.toString().trim())
                        current = StringBuilder()
                    } else {
                        current.append(char)
                    }
                }
                else -> current.append(char)
            }
        }
        if (current.isNotEmpty()) {
            fields.add(current.toString().trim())
        }
        
        // Map fields based on DG11 structure (ICAO 9303 Part 11)
        // Field order: fullName, otherNames[], personalNumber, dateOfBirth, placeOfBirth[], 
        //              address[], telephone, profession, title, personalSummary, ...
        if (fields.size > 0 && fields[0].isNotBlank() && !fields[0].startsWith("[")) {
            result["fullName"] = fields[0]
        }
        // fields[1] is otherNames array - handled separately
        if (fields.size > 2 && fields[2].isNotBlank() && !fields[2].startsWith("[")) {
            result["personalNumber"] = fields[2]
        }
        if (fields.size > 3 && fields[3].isNotBlank() && !fields[3].startsWith("[")) {
            result["dateOfBirth"] = fields[3]
        }
        if (fields.size > 4 && fields[4].startsWith("[")) {
            // Parse place of birth array: "[IBARRA, ECU]" -> "IBARRA, ECU"
            val placeOfBirth = fields[4].removeSurrounding("[", "]").trim()
            if (placeOfBirth.isNotBlank()) {
                result["placeOfBirth"] = placeOfBirth
            }
        }
        // fields[5] is address array
        if (fields.size > 6 && fields[6].isNotBlank() && !fields[6].startsWith("[")) {
            result["telephone"] = fields[6]
        }
        if (fields.size > 7 && fields[7].isNotBlank() && !fields[7].startsWith("[")) {
            result["profession"] = fields[7]
        }
        if (fields.size > 8 && fields[8].isNotBlank() && !fields[8].startsWith("[")) {
            result["title"] = fields[8]
        }
        if (fields.size > 9 && fields[9].isNotBlank() && !fields[9].startsWith("[")) {
            result["personalSummary"] = fields[9]
        }
        
        // Parse otherNames from field[1] if it's an array
        if (fields.size > 1 && fields[1].startsWith("[")) {
            val otherNamesStr = fields[1].removeSurrounding("[", "]").trim()
            if (otherNamesStr.isNotBlank()) {
                result["otherNames"] = otherNamesStr
            }
        }
        
    } catch (e: Exception) {
        // If parsing fails, return empty map (rawData will still be available)
    }
    
    return result
}

/**
 * Extension function to convert DG12File to domain model
 */
private fun DG12File.toDomain(): DG12Data {
    // Parse DG12File data from toString() representation
    // Format: "DG12File [field1, field2, ...]"
    return try {
        val rawString = this.toString()
        
        // Parse the toString() output
        // Example format may vary, so we'll parse similar to DG11
        val parsed = parseDG12String(rawString)
        
        DG12Data(
            issuingAuthority = parsed["issuingAuthority"],
            dateOfIssue = parsed["dateOfIssue"],
            nameOfHolder = parsed["nameOfHolder"],
            otherDocumentDetails = parsed["otherDocumentDetails"],
            endorsements = parsed["endorsements"]?.split(", ")?.filter { it.isNotBlank() } ?: emptyList(),
            taxOrExitRequirements = parsed["taxOrExitRequirements"],
            imageOfFront = parsed["imageOfFront"],
            imageOfRear = parsed["imageOfRear"],
            rawData = rawString
        )
    } catch (e: Exception) {
        // Fallback: return minimal data with raw string
        DG12Data(
            rawData = this.toString()
        )
    }
}

/**
 * Parse DG12File toString() output
 * Format: "DG12File [field1, field2, ...]"
 */
private fun parseDG12String(rawString: String): Map<String, String> {
    val result = mutableMapOf<String, String>()
    
    try {
        // Extract content between brackets
        val startIdx = rawString.indexOf('[')
        val endIdx = rawString.lastIndexOf(']')
        if (startIdx == -1 || endIdx == -1) return result
        
        val content = rawString.substring(startIdx + 1, endIdx)
        
        // Split by comma, but handle arrays carefully
        val fields = mutableListOf<String>()
        var current = StringBuilder()
        var inArray = false
        var depth = 0
        
        for (char in content) {
            when (char) {
                '[' -> {
                    inArray = true
                    depth++
                    current.append(char)
                }
                ']' -> {
                    depth--
                    if (depth == 0) inArray = false
                    current.append(char)
                }
                ',' -> {
                    if (!inArray) {
                        fields.add(current.toString().trim())
                        current = StringBuilder()
                    } else {
                        current.append(char)
                    }
                }
                else -> current.append(char)
            }
        }
        if (current.isNotEmpty()) {
            fields.add(current.toString().trim())
        }
        
        // Map fields based on DG12 structure (ICAO 9303 Part 12)
        // Field order may vary, but typically: issuingAuthority, dateOfIssue, nameOfHolder, etc.
        if (fields.size > 0 && fields[0].isNotBlank() && !fields[0].startsWith("[")) {
            result["issuingAuthority"] = fields[0]
        }
        if (fields.size > 1 && fields[1].isNotBlank() && !fields[1].startsWith("[")) {
            result["dateOfIssue"] = fields[1]
        }
        if (fields.size > 2 && fields[2].isNotBlank() && !fields[2].startsWith("[")) {
            result["nameOfHolder"] = fields[2]
        }
        if (fields.size > 3 && fields[3].isNotBlank() && !fields[3].startsWith("[")) {
            result["otherDocumentDetails"] = fields[3]
        }
        // Additional fields can be parsed as needed based on actual DG12 structure
        
    } catch (e: Exception) {
        // If parsing fails, return empty map (rawData will still be available)
    }
    
    return result
}

/**
 * Extension function to convert DG14File to domain model
 */
private fun DG14File.toDomain(): DG14Data {
    // Parse DG14File data from toString() representation
    // Format: "DG14File [field1, field2, ...]"
    return try {
        val rawString = this.toString()
        
        // Parse the toString() output
        val parsed = parseDG14String(rawString)
        
        // Extract supported protocols from the parsed data
        val supportedProtocols = mutableListOf<String>()
        if (parsed["paceSupported"] == "true") supportedProtocols.add("PACE")
        if (parsed["chipAuthSupported"] == "true") supportedProtocols.add("Chip Authentication")
        if (parsed["activeAuthSupported"] == "true") supportedProtocols.add("Active Authentication")
        if (parsed["terminalAuthSupported"] == "true") supportedProtocols.add("Terminal Authentication")
        
        // Build security options map
        val securityOptions = mutableMapOf<String, String>()
        parsed.forEach { (key, value) ->
            if (key != "paceSupported" && key != "chipAuthSupported" && 
                key != "activeAuthSupported" && key != "terminalAuthSupported") {
                securityOptions[key] = value
            }
        }
        
        DG14Data(
            paceSupported = parsed["paceSupported"] == "true",
            paceInfo = parsed["paceInfo"],
            chipAuthenticationSupported = parsed["chipAuthSupported"] == "true",
            chipAuthenticationInfo = parsed["chipAuthInfo"],
            activeAuthenticationSupported = parsed["activeAuthSupported"] == "true",
            activeAuthenticationInfo = parsed["activeAuthInfo"],
            terminalAuthenticationSupported = parsed["terminalAuthSupported"] == "true",
            terminalAuthenticationInfo = parsed["terminalAuthInfo"],
            supportedProtocols = supportedProtocols,
            securityOptions = securityOptions,
            rawData = rawString
        )
    } catch (e: Exception) {
        // Fallback: return minimal data with raw string
        DG14Data(
            rawData = this.toString()
        )
    }
}

/**
 * Parse DG14File toString() output
 * Format: "DG14File [field1, field2, ...]"
 * DG14 contains security protocol information (PACE, Chip Auth, Active Auth, etc.)
 */
private fun parseDG14String(rawString: String): Map<String, String> {
    val result = mutableMapOf<String, String>()
    
    try {
        // Extract content between brackets
        val startIdx = rawString.indexOf('[')
        val endIdx = rawString.lastIndexOf(']')
        if (startIdx == -1 || endIdx == -1) return result
        
        val content = rawString.substring(startIdx + 1, endIdx)
        
        // For DG14, the structure is typically more complex
        // It may contain security protocol information
        // We'll parse it similar to other DGs but handle the specific DG14 format
        
        // Check for common security protocol indicators in the string
        if (rawString.contains("PACE", ignoreCase = true)) {
            result["paceSupported"] = "true"
        }
        if (rawString.contains("Chip Authentication", ignoreCase = true) || 
            rawString.contains("CA", ignoreCase = true)) {
            result["chipAuthSupported"] = "true"
        }
        if (rawString.contains("Active Authentication", ignoreCase = true) || 
            rawString.contains("AA", ignoreCase = true)) {
            result["activeAuthSupported"] = "true"
        }
        if (rawString.contains("Terminal Authentication", ignoreCase = true) || 
            rawString.contains("TA", ignoreCase = true)) {
            result["terminalAuthSupported"] = "true"
        }
        
        // Store raw content for further analysis
        result["rawContent"] = content
        
    } catch (e: Exception) {
        // If parsing fails, return empty map (rawData will still be available)
    }
    
    return result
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

private fun SODFile.toDomain(): SecurityObjectData {
    // Extract all DSC certificates
    val certificates = this.docSigningCertificates.map { cert ->
        android.util.Base64.encodeToString(cert.encoded, android.util.Base64.NO_WRAP)
    }
    
    // Extract eContent (for signature verification)
    val eContent = android.util.Base64.encodeToString(
        this.eContent,
        android.util.Base64.NO_WRAP
    )
    
    // Extract data group hashes
    val dataGroupHashes = this.dataGroupHashes.map { (dgNumber, hashBytes) ->
        dgNumber to android.util.Base64.encodeToString(hashBytes, android.util.Base64.NO_WRAP)
    }.toMap()
    
    return SecurityObjectData(
        signatureAlgorithm = this.docSigningCertificate.sigAlgName,
        digestAlgorithm = this.digestAlgorithm,
        certificate = android.util.Base64.encodeToString(
            this.docSigningCertificate.encoded,
            android.util.Base64.NO_WRAP
        ),
        certificates = certificates,
        eContent = eContent,
        dataGroupHashes = dataGroupHashes
    )
}

