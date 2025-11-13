package com.padimaster.app.passport.core.nfc

import android.nfc.tech.IsoDep
import android.util.Log
import com.padimaster.app.passport.core.constants.ApduCommands
import com.padimaster.app.passport.core.constants.ApduConstants
import com.padimaster.app.passport.core.utils.ByteUtils
import com.padimaster.app.passport.domain.models.*

/**
 * Low-level NFC tag reader for sending APDU commands
 * 
 * Responsibilities:
 * - Send APDU commands to the chip
 * - Parse responses
 * - Handle status words
 */
class NfcTagReader(
    private val isoDep: IsoDep
) {
    private val logger = Logger("NfcTagReader")
    
    /**
     * Send APDU command and receive response
     */
    fun sendCommand(command: ByteArray): PassportResult<RawResponse> {
        return try {
            logger.d("Sending command: ${ByteUtils.toHex(command)}")
            
            val response = isoDep.transceive(command)
            
            logger.d("Received response: ${ByteUtils.toHex(response)}")
            
            val statusWord = ByteUtils.extractStatusWord(response)
                ?: return PassportResult.Error(
                    PassportError.ReadError(
                        message = "Invalid response: too short",
                        phase = "command"
                    )
                )
            
            val sw = StatusWord(statusWord.first, statusWord.second)
            logger.d("Status: ${sw.hex} - ${sw.message}")
            
            PassportResult.Success(
                RawResponse(
                    data = response,
                    statusWord = sw,
                    success = sw.isSuccess
                )
            )
            
        } catch (e: Exception) {
            logger.e("Error sending command", e)
            PassportResult.Error(
                PassportError.ConnectionError(
                    message = "Failed to send command: ${e.message}",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Select eMRTD application
     */
    fun selectApplication(): PassportResult<RawResponse> {
        val command = ApduCommands.selectByAid(ApduConstants.FileId.EMRTD_AID)
        return sendCommand(command)
    }
    
    /**
     * Select file by identifier
     */
    fun selectFile(
        fileId: ByteArray,
        p2: Byte = ApduConstants.P2_SELECT.FIRST_OR_ONLY,
        includeLe: Boolean = false
    ): PassportResult<RawResponse> {
        val command = ApduCommands.selectByFileId(fileId, p2, includeLe)
        return sendCommand(command)
    }
    
    /**
     * Read binary data from current file
     */
    fun readBinary(offset: Int, length: Int): PassportResult<RawResponse> {
        val command = ApduCommands.readBinary(offset, length)
        return sendCommand(command)
    }
    
    /**
     * Read binary data using Short File Identifier
     */
    fun readBinaryWithSfid(sfid: Int, offset: Int, length: Int): PassportResult<RawResponse> {
        val command = ApduCommands.readBinaryWithSfid(sfid, offset, length)
        return sendCommand(command)
    }
    
    /**
     * Read entire file in chunks
     */
    fun readFileInChunks(
        maxChunkSize: Int = ApduConstants.Limits.MAX_CHUNK_SIZE,
        onProgress: ((Int) -> Unit)? = null
    ): PassportResult<ByteArray> {
        val data = mutableListOf<Byte>()
        var offset = 0
        
        while (true) {
            when (val result = readBinary(offset, maxChunkSize)) {
                is PassportResult.Success -> {
                    val response = result.data
                    
                    // Check status word
                    when {
                        response.statusWord.isSuccess -> {
                            val chunk = ByteUtils.extractData(response.data)
                            data.addAll(chunk.toList())
                            
                            onProgress?.invoke(data.size)
                            
                            // If chunk is smaller than requested, we're done
                            if (chunk.size < maxChunkSize) {
                                break
                            }
                            
                            offset += chunk.size
                        }
                        response.statusWord.sw1 == ApduConstants.SW.OFFSET_OUT_OF_RANGE_SW1 -> {
                            // End of file
                            break
                        }
                        else -> {
                            return PassportResult.Error(
                                PassportError.ReadError(
                                    message = "Read failed with status: ${response.statusWord.hex}",
                                    phase = "read_chunks"
                                )
                            )
                        }
                    }
                }
                is PassportResult.Error -> return result
            }
        }
        
        return PassportResult.Success(data.toByteArray())
    }
    
    /**
     * Get challenge (for testing connection)
     */
    fun getChallenge(length: Int = 8): PassportResult<RawResponse> {
        val command = ApduCommands.getChallenge(length)
        return sendCommand(command)
    }
    
    private class Logger(private val tag: String) {
        fun d(message: String) = Log.d(tag, message)
        fun e(message: String, throwable: Throwable) = Log.e(tag, message, throwable)
    }
}

