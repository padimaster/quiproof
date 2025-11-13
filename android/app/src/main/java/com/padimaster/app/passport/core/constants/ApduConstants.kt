package com.padimaster.app.passport.core.constants

/**
 * APDU command constants according to ISO/IEC 7816-4 and ICAO 9303
 */
object ApduConstants {
    
    // Class bytes (CLA)
    object CLA {
        const val STANDARD: Byte = 0x00
    }
    
    // Instruction bytes (INS)
    object INS {
        const val SELECT: Byte = 0xA4.toByte()
        const val READ_BINARY: Byte = 0xB0.toByte()
        const val GET_CHALLENGE: Byte = 0x84.toByte()
    }
    
    // Parameter 1 (P1) for SELECT command
    object P1_SELECT {
        const val BY_FILE_ID: Byte = 0x02
        const val BY_NAME: Byte = 0x04
        const val BY_SHORT_FILE_ID: Byte = 0x00
    }
    
    // Parameter 2 (P2) for SELECT command
    object P2_SELECT {
        const val FIRST_OR_ONLY: Byte = 0x0C
        const val NO_RESPONSE: Byte = 0x0C
        const val RETURN_FCI: Byte = 0x04
        const val NO_DATA: Byte = 0x00
    }
    
    // File identifiers according to ICAO 9303
    object FileId {
        val MASTER_FILE = byteArrayOf(0x3F, 0x00)
        val EF_COM = byteArrayOf(0x01, 0x1E)
        val DG1 = byteArrayOf(0x01, 0x01)  // MRZ data
        val DG2 = byteArrayOf(0x01, 0x02)  // Face image
        val DG3 = byteArrayOf(0x01, 0x03)  // Fingerprints
        val DG14 = byteArrayOf(0x01, 0x0E) // Security infos
        val DG15 = byteArrayOf(0x01, 0x0F) // Active authentication
        val EF_SOD = byteArrayOf(0x01, 0x1D) // Security Object
        
        // Application Identifier for eMRTD
        val EMRTD_AID = byteArrayOf(
            0xA0.toByte(), 0x00, 0x00,
            0x02, 0x47, 0x10, 0x01
        )
    }
    
    // Short File Identifiers (SFID)
    object SFID {
        const val DG1: Int = 0x01
        const val DG2: Int = 0x02
        const val EF_COM: Int = 0x1E
        const val MASK: Int = 0x80 // Bit 8 set indicates SFID usage
    }
    
    // Status words
    object SW {
        const val SUCCESS_SW1: Int = 0x90
        const val SUCCESS_SW2: Int = 0x00
        const val MORE_DATA_AVAILABLE: Int = 0x61
        const val WRONG_LENGTH_SW1: Int = 0x67
        const val WRONG_LENGTH_SW2: Int = 0x00
        const val FILE_NOT_FOUND_SW1: Int = 0x6A
        const val FILE_NOT_FOUND_SW2: Int = 0x82
        const val SECURITY_STATUS_NOT_SATISFIED_SW1: Int = 0x69
        const val SECURITY_STATUS_NOT_SATISFIED_SW2: Int = 0x82
        const val OFFSET_OUT_OF_RANGE_SW1: Int = 0x6B
        const val OFFSET_OUT_OF_RANGE_SW2: Int = 0x00
    }
    
    // Timeouts and limits
    object Limits {
        const val DEFAULT_TIMEOUT_MS = 10000
        const val EXTENDED_TIMEOUT_MS = 20000
        const val MAX_CHUNK_SIZE = 224
        const val LARGE_CHUNK_SIZE = 256
    }
    
    // MRZ field lengths
    object MrzLengths {
        const val DOCUMENT_NUMBER = 9
        const val DATE_FORMAT_LENGTH = 6 // YYMMDD
    }
}

/**
 * APDU command builders for common operations
 */
object ApduCommands {
    
    /**
     * Build SELECT command by Application Identifier (AID)
     */
    fun selectByAid(aid: ByteArray): ByteArray {
        return byteArrayOf(
            ApduConstants.CLA.STANDARD,
            ApduConstants.INS.SELECT,
            ApduConstants.P1_SELECT.BY_NAME,
            ApduConstants.P2_SELECT.NO_RESPONSE,
            aid.size.toByte()
        ) + aid
    }
    
    /**
     * Build SELECT command by File Identifier
     */
    fun selectByFileId(
        fileId: ByteArray,
        p2: Byte = ApduConstants.P2_SELECT.FIRST_OR_ONLY,
        includeLe: Boolean = false
    ): ByteArray {
        val command = byteArrayOf(
            ApduConstants.CLA.STANDARD,
            ApduConstants.INS.SELECT,
            ApduConstants.P1_SELECT.BY_FILE_ID,
            p2,
            fileId.size.toByte()
        ) + fileId
        
        return if (includeLe) {
            command + byteArrayOf(0x00) // Le = 0x00 (max available)
        } else {
            command
        }
    }
    
    /**
     * Build READ BINARY command
     */
    fun readBinary(offset: Int, length: Int): ByteArray {
        val p1 = (offset shr 8).toByte()
        val p2 = (offset and 0xFF).toByte()
        
        return byteArrayOf(
            ApduConstants.CLA.STANDARD,
            ApduConstants.INS.READ_BINARY,
            p1,
            p2,
            length.toByte()
        )
    }
    
    /**
     * Build READ BINARY with Short File Identifier (SFID)
     */
    fun readBinaryWithSfid(sfid: Int, offset: Int, length: Int): ByteArray {
        val p1 = (ApduConstants.SFID.MASK or sfid).toByte()
        val p2 = (offset and 0xFF).toByte()
        
        return byteArrayOf(
            ApduConstants.CLA.STANDARD,
            ApduConstants.INS.READ_BINARY,
            p1,
            p2,
            length.toByte()
        )
    }
    
    /**
     * Build GET CHALLENGE command
     */
    fun getChallenge(length: Int = 8): ByteArray {
        return byteArrayOf(
            ApduConstants.CLA.STANDARD,
            ApduConstants.INS.GET_CHALLENGE,
            0x00,
            0x00,
            length.toByte()
        )
    }
}

