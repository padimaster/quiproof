package com.padimaster.app.passport.domain.models

/**
 * Domain models for passport reading operations
 */

data class PassportData(
    val mrz: MrzData,
    val sod: SecurityObjectData,
    val photo: PhotoData? = null,
    val dg11: DG11Data? = null, // Additional Personal Details
    val dg12: DG12Data? = null, // Additional Document Details
    val dg14: DG14Data? = null, // Security Options
    val passiveAuth: PassiveAuthResult? = null,
    val dg1Base64: String? = null, // Raw DG1 data encoded in base64
    val sodBase64: String? = null // Raw SOD data encoded in base64
)

data class MrzData(
    val documentCode: String,
    val issuingState: String,
    val documentNumber: String,
    val dateOfBirth: String,
    val gender: String,
    val dateOfExpiry: String,
    val nationality: String,
    val primaryIdentifier: String,
    val secondaryIdentifier: String,
    val rawMrz: String
)

data class SecurityObjectData(
    val signatureAlgorithm: String,
    val digestAlgorithm: String,
    val certificate: String, // Base64 encoded
    val certificates: List<String> = emptyList(), // All DSC certificates (base64)
    val eContent: String? = null, // SOD eContent (base64) for signature verification
    val dataGroupHashes: Map<Int, String> = emptyMap() // Data group number -> hash (base64)
)

data class PhotoData(
    val base64: String,
    val mimeType: String,
    val width: Int,
    val height: Int
)

data class DG11Data(
    val fullName: String? = null,
    val personalNumber: String? = null,
    val placeOfBirth: String? = null,
    val dateOfBirth: String? = null, // Full date format (may differ from MRZ)
    val gender: String? = null,
    val nationality: String? = null,
    val residenceAddress: String? = null,
    val telephone: String? = null,
    val profession: String? = null,
    val title: String? = null,
    val personalSummary: String? = null,
    val otherNames: List<String> = emptyList(),
    val rawData: String? = null // Raw DG11 data for debugging
)

data class DG12Data(
    val issuingAuthority: String? = null,
    val dateOfIssue: String? = null,
    val nameOfHolder: String? = null, // Alternative name format
    val otherDocumentDetails: String? = null,
    val endorsements: List<String> = emptyList(),
    val taxOrExitRequirements: String? = null,
    val imageOfFront: String? = null, // Base64 encoded image if present
    val imageOfRear: String? = null, // Base64 encoded image if present
    val rawData: String? = null // Raw DG12 data for debugging
)

data class DG14Data(
    val paceSupported: Boolean = false, // Password Authenticated Connection Establishment
    val paceInfo: String? = null, // PACE protocol information
    val chipAuthenticationSupported: Boolean = false,
    val chipAuthenticationInfo: String? = null,
    val activeAuthenticationSupported: Boolean = false,
    val activeAuthenticationInfo: String? = null,
    val terminalAuthenticationSupported: Boolean = false,
    val terminalAuthenticationInfo: String? = null,
    val supportedProtocols: List<String> = emptyList(), // List of supported security protocols
    val securityOptions: Map<String, String> = emptyMap(), // Additional security options
    val rawData: String? = null // Raw DG14 data for debugging
)

data class PassiveAuthResult(
    val success: Boolean,
    val dataGroupHashesValid: Boolean,
    val certificateChainValid: Boolean? = null, // null = not validated (do in JS)
    val signatureValid: Boolean,
    val errors: List<String> = emptyList(),
    // DG11 hash verification (done in Kotlin, sent to frontend for transparency)
    val dg11HashValid: Boolean? = null, // null = DG11 not present, true/false = valid/invalid
    val dg11HashCalculated: String? = null, // Base64 encoded calculated hash
    val dg11HashExpected: String? = null, // Base64 encoded expected hash from SOD
    // DG12 hash verification (done in Kotlin, sent to frontend for transparency)
    val dg12HashValid: Boolean? = null, // null = DG12 not present, true/false = valid/invalid
    val dg12HashCalculated: String? = null, // Base64 encoded calculated hash
    val dg12HashExpected: String? = null, // Base64 encoded expected hash from SOD
    // DG14 hash verification (done in Kotlin, sent to frontend for transparency)
    val dg14HashValid: Boolean? = null, // null = DG14 not present, true/false = valid/invalid
    val dg14HashCalculated: String? = null, // Base64 encoded calculated hash
    val dg14HashExpected: String? = null // Base64 encoded expected hash from SOD
)

data class BacCredentials(
    val documentNumber: String,
    val dateOfBirth: String, // YYMMDD format
    val dateOfExpiry: String // YYMMDD format
) {
    fun validate(): ValidationResult {
        val errors = mutableListOf<String>()
        
        if (documentNumber.length != 9) {
            errors.add("Document number must be exactly 9 characters (got ${documentNumber.length})")
        }
        
        if (dateOfBirth.length != 6) {
            errors.add("Date of birth must be in YYMMDD format (got ${dateOfBirth.length} characters)")
        }
        
        if (dateOfExpiry.length != 6) {
            errors.add("Date of expiry must be in YYMMDD format (got ${dateOfExpiry.length} characters)")
        }
        
        return if (errors.isEmpty()) {
            ValidationResult.Valid
        } else {
            ValidationResult.Invalid(errors)
        }
    }
}

sealed class ValidationResult {
    object Valid : ValidationResult()
    data class Invalid(val errors: List<String>) : ValidationResult()
}

data class TagInfo(
    val tagId: String,
    val techList: List<String>
)

data class ChipInfo(
    val timeout: Int,
    val maxTransceiveLength: Int,
    val extendedLengthSupported: Boolean
)

data class RawResponse(
    val data: ByteArray,
    val statusWord: StatusWord,
    val success: Boolean
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false

        other as RawResponse

        if (!data.contentEquals(other.data)) return false
        if (statusWord != other.statusWord) return false
        if (success != other.success) return false

        return true
    }

    override fun hashCode(): Int {
        var result = data.contentHashCode()
        result = 31 * result + statusWord.hashCode()
        result = 31 * result + success.hashCode()
        return result
    }
}

data class StatusWord(
    val sw1: Int,
    val sw2: Int
) {
    val hex: String
        get() = String.format("%02X%02X", sw1, sw2)
    
    val message: String
        get() = when {
            sw1 == 0x90 && sw2 == 0x00 -> "SUCCESS - Command executed successfully"
            sw1 == 0x61 -> "Success with $sw2 bytes available"
            sw1 == 0x62 -> "Warning: State unchanged"
            sw1 == 0x63 -> "Warning: State changed"
            sw1 == 0x64 -> "Error: State unchanged"
            sw1 == 0x65 -> "Error: State changed"
            sw1 == 0x66 -> "Error: Security related"
            sw1 == 0x67 && sw2 == 0x00 -> "Error: Wrong length"
            sw1 == 0x68 -> "Error: Functions in CLA not supported"
            sw1 == 0x69 -> "Error: Command not allowed"
            sw1 == 0x6A -> "Error: Wrong parameters P1-P2"
            sw1 == 0x6B && sw2 == 0x00 -> "Error: Wrong parameters P1-P2"
            sw1 == 0x6C -> "Error: Wrong Le field"
            sw1 == 0x6D && sw2 == 0x00 -> "Error: Instruction code not supported"
            sw1 == 0x6E && sw2 == 0x00 -> "Error: Class not supported"
            sw1 == 0x6F && sw2 == 0x00 -> "Error: No precise diagnosis"
            else -> "Unknown status code"
        }
    
    val isSuccess: Boolean
        get() = sw1 == 0x90 && sw2 == 0x00
}

