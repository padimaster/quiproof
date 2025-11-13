package com.padimaster.app.passport.core.utils

/**
 * Utility functions for byte array operations
 */
object ByteUtils {
    
    /**
     * Convert byte array to hex string
     */
    fun toHex(bytes: ByteArray): String {
        return bytes.joinToString(" ") { String.format("%02X", it) }
    }
    
    /**
     * Convert byte array to hex string without spaces
     */
    fun toHexCompact(bytes: ByteArray): String {
        return bytes.joinToString("") { String.format("%02X", it) }
    }
    
    /**
     * Convert byte array to binary string
     */
    fun toBinary(bytes: ByteArray): String {
        return bytes.joinToString(" ") { 
            String.format("%8s", Integer.toBinaryString(it.toInt() and 0xFF)).replace(' ', '0')
        }
    }
    
    /**
     * Convert byte array to decimal string
     */
    fun toDecimal(bytes: ByteArray): String {
        return bytes.joinToString(", ") { (it.toInt() and 0xFF).toString() }
    }
    
    /**
     * Create ASCII representation of bytes
     */
    fun toAscii(bytes: ByteArray): String {
        return bytes.map { byte ->
            val c = byte.toInt() and 0xFF
            if (c in 32..126) c.toChar() else '.'
        }.joinToString("")
    }
    
    /**
     * Create hex dump with offsets and ASCII representation
     */
    fun createHexDump(bytes: ByteArray, chunkSize: Int = 16): List<String> {
        val lines = mutableListOf<String>()
        
        for (i in bytes.indices step chunkSize) {
            val chunk = bytes.sliceArray(i until minOf(i + chunkSize, bytes.size))
            
            val offset = String.format("%04X", i)
            val hex = chunk.joinToString(" ") { String.format("%02X", it) }
            val hexPadded = hex.padEnd(chunkSize * 3 - 1)
            val ascii = toAscii(chunk)
            
            lines.add("$offset  $hexPadded  |$ascii|")
        }
        
        return lines
    }
    
    /**
     * Extract status word from response
     */
    fun extractStatusWord(response: ByteArray): Pair<Int, Int>? {
        if (response.size < 2) return null
        
        val sw1 = response[response.size - 2].toInt() and 0xFF
        val sw2 = response[response.size - 1].toInt() and 0xFF
        
        return Pair(sw1, sw2)
    }
    
    /**
     * Extract data (without status word) from response
     */
    fun extractData(response: ByteArray): ByteArray {
        if (response.size <= 2) return byteArrayOf()
        return response.sliceArray(0 until response.size - 2)
    }
}

