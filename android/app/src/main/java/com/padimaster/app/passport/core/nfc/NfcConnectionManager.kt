package com.padimaster.app.passport.core.nfc

import android.nfc.Tag
import android.nfc.tech.IsoDep
import android.util.Log
import com.padimaster.app.passport.core.constants.ApduConstants
import com.padimaster.app.passport.domain.models.*

/**
 * Manages NFC connections and basic tag operations
 * 
 * Responsibilities:
 * - Connect/disconnect to NFC tags
 * - Manage IsoDep connections
 * - Handle connection lifecycle
 */
class NfcConnectionManager(
    private val tag: Tag
) {
    private var isoDep: IsoDep? = null
    private val logger = Logger("NfcConnectionManager")
    
    val isConnected: Boolean
        get() = isoDep?.isConnected == true
    
    /**
     * Connect to the NFC tag
     */
    fun connect(timeoutMs: Int = ApduConstants.Limits.EXTENDED_TIMEOUT_MS): PassportResult<IsoDep> {
        return try {
            // If we already have a connected instance, reuse it
            isoDep?.let { existing ->
                if (existing.isConnected) {
                    logger.d("Reusing existing connection to NFC chip")
                    return PassportResult.Success(existing)
                }
            }
            
            // Check if tag supports IsoDep
            val isoDepInstance = IsoDep.get(tag)
                ?: return PassportResult.Error(PassportError.TagNotCompatible())
            
            // Connect if not already connected
            if (!isoDepInstance.isConnected) {
                try {
                    isoDepInstance.connect()
                    logger.d("Connected to NFC chip")
                } catch (e: Exception) {
                    // If connection fails with "Only one TagTechnology can be connected at a time",
                    // it means another technology is connected. Try to close other technologies first.
                    val errorMsg = e.message ?: ""
                    if (errorMsg.contains("Only one TagTechnology", ignoreCase = true)) {
                        logger.w("Another technology is connected, attempting to close it first")
                        // Try to close NfcA if it exists
                        try {
                            android.nfc.tech.NfcA.get(tag)?.let { nfcA ->
                                if (nfcA.isConnected) {
                                    nfcA.close()
                                    logger.d("Closed NfcA connection")
                                }
                            }
                        } catch (closeError: Exception) {
                            logger.w("Error closing NfcA: ${closeError.message}")
                        }
                        
                        // Retry connection
                        isoDepInstance.connect()
                        logger.d("Connected to NFC chip after closing other technology")
                    } else {
                        throw e
                    }
                }
            } else {
                logger.d("Already connected to NFC chip")
            }
            
            // Set timeout
            isoDepInstance.timeout = timeoutMs
            logger.d("Timeout set to: ${timeoutMs}ms")
            
            isoDep = isoDepInstance
            PassportResult.Success(isoDepInstance)
            
        } catch (e: Exception) {
            logger.e("Failed to connect to tag", e)
            PassportResult.Error(
                PassportError.ConnectionError(
                    message = "Failed to connect to NFC chip: ${e.message}",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Disconnect from the NFC tag
     */
    fun disconnect() {
        try {
            isoDep?.let { connection ->
                if (connection.isConnected) {
                    connection.close()
                    logger.d("Disconnected from NFC chip")
                }
            }
        } catch (e: Exception) {
            logger.e("Error disconnecting from tag", e)
        } finally {
            isoDep = null
        }
    }
    
    /**
     * Get chip information
     */
    fun getChipInfo(): ChipInfo? {
        val connection = isoDep ?: return null
        
        return ChipInfo(
            timeout = connection.timeout,
            maxTransceiveLength = connection.maxTransceiveLength,
            extendedLengthSupported = connection.isExtendedLengthApduSupported
        )
    }
    
    /**
     * Get tag information
     */
    fun getTagInfo(): TagInfo {
        return TagInfo(
            tagId = tag.id.joinToString("") { String.format("%02X", it) },
            techList = tag.techList.toList()
        )
    }
    
    /**
     * Check if connection is still valid
     */
    fun isConnectionValid(): Boolean {
        val connection = isoDep ?: return false
        
        return try {
            connection.isConnected
        } catch (e: Exception) {
            logger.w("Connection validation failed", e)
            false
        }
    }
    
    /**
     * Reconnect if connection is lost
     */
    fun reconnect(timeoutMs: Int = ApduConstants.Limits.EXTENDED_TIMEOUT_MS): PassportResult<IsoDep> {
        disconnect()
        return connect(timeoutMs)
    }
    
    /**
     * Get the IsoDep instance (for low-level operations)
     */
    fun getIsoDep(): IsoDep? = isoDep
}

/**
 * Simple logger wrapper
 */
private class Logger(private val tag: String) {
    fun d(message: String) = Log.d(tag, message)
    fun w(message: String, throwable: Throwable? = null) {
        if (throwable != null) {
            Log.w(tag, message, throwable)
        } else {
            Log.w(tag, message)
        }
    }
    fun e(message: String, throwable: Throwable? = null) {
        if (throwable != null) {
            Log.e(tag, message, throwable)
        } else {
            Log.e(tag, message)
        }
    }
}

