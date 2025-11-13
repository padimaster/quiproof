package com.padimaster.app.passport.domain.models

/**
 * Domain models for passport reading operations
 */

data class PassportData(
    val mrz: MrzData,
    val sod: SecurityObjectData,
    val photo: PhotoData? = null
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
    val certificate: String // Base64 encoded
)

data class PhotoData(
    val base64: String,
    val mimeType: String,
    val width: Int,
    val height: Int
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

