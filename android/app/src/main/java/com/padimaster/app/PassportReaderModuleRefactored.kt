package com.padimaster.app

import android.app.Activity
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.bridge.*
import com.padimaster.app.passport.bridge.ReactNativeBridge
import com.padimaster.app.passport.core.nfc.NfcConnectionManager
import com.padimaster.app.passport.core.utils.DateFormatter
import com.padimaster.app.passport.domain.models.*
import com.padimaster.app.passport.features.PassportOrchestrator
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Refactored PassportReaderModule with clean architecture
 * 
 * Responsibilities:
 * - React Native bridge interface
 * - NFC adapter management
 * - Coordinate between React Native and domain layer
 * 
 * All complex logic is delegated to specialized components.
 */
class PassportReaderModuleRefactored(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {
    
    private val TAG = "PassportReader"
    
    // Core components
    private var nfcAdapter: NfcAdapter? = null
    private val bridge = ReactNativeBridge(reactContext)
    private val uiHandler = Handler(Looper.getMainLooper())
    private val backgroundExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    
    // Orchestrator for passport operations
    private var orchestrator = PassportOrchestrator(reactContext)
    
    // Current tag storage for Phase 2
    private var currentTag: Tag? = null
    
    // Event listener management
    private var listenerCount = 0
    
    init {
        nfcAdapter = NfcAdapter.getDefaultAdapter(reactContext)
        instance = this
        Log.d(TAG, "PassportReaderModule initialized")
    }
    
    companion object {
        @Volatile
        private var instance: PassportReaderModuleRefactored? = null
        
        fun getInstance(): PassportReaderModuleRefactored? = instance
    }
    
    override fun getName(): String = "PassportReader"
    
    override fun getConstants(): MutableMap<String, Any> {
        return hashMapOf(
            "MODULE_NAME" to "PassportReader",
            "VERSION" to "2.0.0"
        )
    }
    
    // ========================================
    // React Native Methods
    // ========================================
    
    @ReactMethod
    fun isNFCSupported(promise: Promise) {
        try {
            val supported = nfcAdapter != null
            Log.d(TAG, "NFC Supported: $supported")
            promise.resolve(supported)
        } catch (e: Exception) {
            Log.e(TAG, "Error checking NFC support", e)
            promise.reject("NFC_ERROR", "Error checking NFC support", e)
        }
    }
    
    @ReactMethod
    fun isNFCEnabled(promise: Promise) {
        try {
            val enabled = nfcAdapter?.isEnabled ?: false
            Log.d(TAG, "NFC Enabled: $enabled")
            promise.resolve(enabled)
        } catch (e: Exception) {
            Log.e(TAG, "Error checking NFC status", e)
            promise.reject("NFC_ERROR", "Error checking NFC status", e)
        }
    }
    
    @ReactMethod
    fun startNFCReader(promise: Promise) {
        try {
            val activity = reactApplicationContext.currentActivity
            if (activity == null) {
                Log.e(TAG, "Activity is null")
                promise.reject("ACTIVITY_NULL", "Activity is null")
                return
            }
            
            if (nfcAdapter == null) {
                Log.e(TAG, "NFC is not supported on this device")
                promise.reject("NFC_NOT_SUPPORTED", "NFC is not supported on this device")
                return
            }
            
            if (!nfcAdapter!!.isEnabled) {
                Log.e(TAG, "NFC is disabled")
                promise.reject("NFC_DISABLED", "NFC is disabled")
                return
            }
            
            Log.d(TAG, "========================================")
            Log.d(TAG, "NFC Reader started successfully")
            Log.d(TAG, "Waiting for NFC tag detection...")
            Log.d(TAG, "========================================")
            
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "Error starting NFC reader", e)
            promise.reject("START_ERROR", "Error starting NFC reader", e)
        }
    }
    
    /**
     * Handle NFC tag detection (called from MainActivity)
     */
    fun handleNFCTag(tag: Tag) {
        val tagId = tag.id.joinToString("") { String.format("%02X", it) }
        
        Log.d(TAG, "========================================")
        Log.d(TAG, "NFC TAG DETECTED")
        Log.d(TAG, "Tag ID: $tagId")
        Log.d(TAG, "========================================")
        
        // Prevent duplicate processing
        if (currentTag != null) {
            val currentTagId = currentTag!!.id.joinToString("") { String.format("%02X", it) }
            if (currentTagId == tagId) {
                Log.d(TAG, "⚠️ Tag $tagId is already being processed, ignoring duplicate")
                return
            } else {
                Log.d(TAG, "⚠️ Different tag detected, cleaning up previous connection")
                orchestrator.cleanup()
            }
        }
        
        try {
            // Store tag for Phase 2
            currentTag = tag
            
            // Get tag info (without connecting - just metadata)
            val connectionManager = NfcConnectionManager(tag)
            val tagInfo = connectionManager.getTagInfo()
            
            Log.d(TAG, "Tag ID: ${tagInfo.tagId}")
            Log.d(TAG, "Tech List: ${tagInfo.techList}")
            
            // Send detection event
            uiHandler.post {
                bridge.sendNfcDetected(tagInfo)
            }
            
            Log.d(TAG, "Starting Phase 1: Raw data reading...")
            Log.d(TAG, "Note: Connection will be established by PassportOrchestrator")
            
            // Read raw data in background
            // The orchestrator will handle connection management
            backgroundExecutor.execute {
                readRawDataPhase(tag)
            }
            
        } catch (e: Exception) {
            Log.e(TAG, "Error handling NFC tag", e)
            handleError(
                PassportError.UnknownError(
                    message = "Error handling NFC tag: ${e.message}",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Phase 1: Read raw data from NFC chip
     */
    private fun readRawDataPhase(tag: Tag) {
        Log.d(TAG, "========================================")
        Log.d(TAG, "PHASE 1: RAW DATA READING")
        Log.d(TAG, "========================================")
        
        try {
            // Use orchestrator to read raw data
            // The orchestrator will handle connection internally
            when (val result = orchestrator.readRawData(tag)) {
                is PassportResult.Success -> {
                    val response = result.data
                    
                    Log.d(TAG, "✓ Raw data read successfully")
                    Log.d(TAG, "Status: ${response.statusWord.hex}")
                    Log.d(TAG, "Data length: ${response.data.size} bytes")
                    
                    // Get chip info from the orchestrator's connection
                    val chipInfo = orchestrator.getChipInfo()
                    
                    // Send events to React Native
                    uiHandler.post {
                        // Send connection info if available
                        chipInfo?.let { info ->
                            bridge.sendNfcConnected(info)
                        }
                        
                        // Send raw data
                        bridge.sendRawDataRead(response)
                        bridge.sendReadComplete("1", "Raw data read successfully")
                    }
                    
                    Log.d(TAG, "⚠ Keeping connection open for Phase 2")
                    Log.d(TAG, "⚠ User must keep passport on phone for Phase 2")
                    
                    // Reset processing flag in MainActivity after a delay
                    // This allows re-scanning if the user removes and re-scans
                    uiHandler.postDelayed({
                        // Allow new tag processing after Phase 1 completes
                        // The connection will remain open for Phase 2
                    }, 2000)
                }
                
                is PassportResult.Error -> {
                    handleError(result.error)
                }
            }
            
        } catch (e: Exception) {
            Log.e(TAG, "Error in Phase 1", e)
            handleError(
                PassportError.ReadError(
                    message = "Failed to read raw data: ${e.message}",
                    phase = "1",
                    cause = e
                )
            )
        }
    }
    
    /**
     * Phase 2: Read full passport with authentication
     */
    @ReactMethod
    fun readFullPassport(
        passportNumber: String,
        dateOfBirth: String,
        dateOfExpiry: String,
        promise: Promise
    ) {
        val tag = currentTag
        if (tag == null) {
            promise.reject("NO_TAG", "No NFC tag detected. Please scan passport first.")
            return
        }
        
        // Convert dates to YYMMDD format
        val dobFormatted = DateFormatter.formatToMrz(dateOfBirth)
        if (dobFormatted == null) {
            promise.reject("INVALID_DATE", "Invalid date of birth format. Use YYYY-MM-DD")
            return
        }
        
        val doeFormatted = DateFormatter.formatToMrz(dateOfExpiry)
        if (doeFormatted == null) {
            promise.reject("INVALID_DATE", "Invalid date of expiry format. Use YYYY-MM-DD")
            return
        }
        
        // Create credentials
        val credentials = BacCredentials(
            documentNumber = passportNumber,
            dateOfBirth = dobFormatted,
            dateOfExpiry = doeFormatted
        )
        
        // Validate credentials
        when (val validation = credentials.validate()) {
            is ValidationResult.Valid -> {
                // Continue
            }
            is ValidationResult.Invalid -> {
                promise.reject(
                    "VALIDATION_ERROR",
                    "Invalid credentials: ${validation.errors.joinToString(", ")}"
                )
                return
            }
        }
        
        // Read in background
        backgroundExecutor.execute {
            readFullPassportInternal(tag, credentials, promise)
        }
    }
    
    /**
     * Internal method to read full passport
     */
    private fun readFullPassportInternal(
        tag: Tag,
        credentials: BacCredentials,
        promise: Promise
    ) {
        Log.d(TAG, "========================================")
        Log.d(TAG, "PHASE 2: FULL PASSPORT READ")
        Log.d(TAG, "========================================")
        
        try {
            // Use orchestrator to read full passport
            val result = orchestrator.readFullPassport(
                tag = tag,
                credentials = credentials,
                onProgress = { phase, message ->
                    uiHandler.post {
                        bridge.sendProgress(phase, message)
                    }
                }
            )
            
            when (result) {
                is PassportResult.Success -> {
                    val passportData = result.data
                    
                    Log.d(TAG, "✓ Full passport read successfully")
                    
                    // Convert to WritableMap and resolve promise
                    uiHandler.post {
                        val dataMap = bridge.toWritableMap(passportData)
                        bridge.sendReadComplete("full_read", "Passport data read successfully")
                        promise.resolve(dataMap)
                    }
                }
                
                is PassportResult.Error -> {
                    handleError(result.error)
                    
                    uiHandler.post {
                        promise.reject(
                            result.error.type.name,
                            result.error.message
                        )
                    }
                }
            }
            
        } catch (e: Exception) {
            Log.e(TAG, "Error in Phase 2", e)
            
            val error = PassportError.ReadError(
                message = "Failed to read passport: ${e.message}",
                phase = "full_read",
                cause = e
            )
            
            handleError(error)
            
            uiHandler.post {
                promise.reject("READ_ERROR", e.message ?: "Error reading passport", e)
            }
        }
    }
    
    /**
     * Clear stored connection and tag
     */
    @ReactMethod
    fun clearStoredConnection(promise: Promise) {
        try {
            orchestrator.cleanup()
            currentTag = null
            Log.d(TAG, "Stored connection cleared")
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "Error clearing stored connection", e)
            promise.reject("CLEAR_ERROR", "Error clearing connection", e)
        }
    }
    
    @ReactMethod
    fun cancelRead(promise: Promise) {
        try {
            orchestrator.cleanup()
            currentTag = null
            Log.d(TAG, "Read operation cancelled")
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CANCEL_ERROR", "Error cancelling read", e)
        }
    }
    
    // ========================================
    // Event Emitter Support
    // ========================================
    
    @ReactMethod
    fun addListener(eventName: String) {
        listenerCount++
        Log.d(TAG, "Listener added for event: $eventName (total: $listenerCount)")
    }
    
    @ReactMethod
    fun removeListeners(count: Int) {
        listenerCount = Math.max(0, listenerCount - count)
        Log.d(TAG, "Removed $count listeners (remaining: $listenerCount)")
    }
    
    // ========================================
    // Helper Methods
    // ========================================
    
    /**
     * Handle errors consistently
     */
    private fun handleError(error: PassportError) {
        Log.e(TAG, "Error: ${error.message}")
        
        uiHandler.post {
            bridge.sendError(error)
        }
    }
}

