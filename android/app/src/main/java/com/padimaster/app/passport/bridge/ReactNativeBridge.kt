package com.padimaster.app.passport.bridge

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.padimaster.app.passport.core.utils.ByteUtils
import com.padimaster.app.passport.domain.models.*

/**
 * Bridge between domain models and React Native
 * 
 * Responsibilities:
 * - Convert domain models to React Native WritableMap
 * - Send events to React Native
 */
class ReactNativeBridge(
    private val reactContext: ReactApplicationContext
) {
    
    /**
     * Send event to React Native
     */
    fun sendEvent(eventName: String, params: WritableMap?) {
        try {
            if (reactContext.hasActiveCatalystInstance()) {
                reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(eventName, params)
            }
        } catch (e: Exception) {
            // Silently fail if React Native is not available
        }
    }
    
    /**
     * Convert PassportData to WritableMap
     */
    fun toWritableMap(data: PassportData): WritableMap {
        return Arguments.createMap().apply {
            // MRZ data
            putString("mrz", data.mrz.rawMrz)
            putString("documentCode", data.mrz.documentCode)
            putString("issuingState", data.mrz.issuingState)
            putString("documentNumber", data.mrz.documentNumber)
            putString("dateOfBirth", data.mrz.dateOfBirth)
            putString("gender", data.mrz.gender)
            putString("dateOfExpiry", data.mrz.dateOfExpiry)
            putString("nationality", data.mrz.nationality)
            putString("primaryIdentifier", data.mrz.primaryIdentifier)
            putString("secondaryIdentifier", data.mrz.secondaryIdentifier)
            
            // SOD data
            putString("signatureAlgorithm", data.sod.signatureAlgorithm)
            putString("digestAlgorithm", data.sod.digestAlgorithm)
            putString("certificate", data.sod.certificate)
            
            // Photo data (if available)
            if (data.photo != null) {
                putMap("photo", Arguments.createMap().apply {
                    putString("base64", data.photo.base64)
                    putString("mimeType", data.photo.mimeType)
                    putInt("width", data.photo.width)
                    putInt("height", data.photo.height)
                })
            } else {
                putNull("photo")
            }
        }
    }
    
    /**
     * Convert RawResponse to WritableMap
     */
    fun toWritableMap(response: RawResponse): WritableMap {
        return Arguments.createMap().apply {
            putString("responseHex", ByteUtils.toHex(response.data))
            putString("statusWord", response.statusWord.hex)
            putString("statusMessage", response.statusWord.message)
            putInt("responseLength", response.data.size)
            putBoolean("success", response.success)
            putInt("sw1", response.statusWord.sw1)
            putInt("sw2", response.statusWord.sw2)
            
            // Bytes array
            putArray("bytes", Arguments.createArray().apply {
                response.data.forEach { byte ->
                    pushInt(byte.toInt() and 0xFF)
                }
            })
            
            // Hex dump
            putArray("hexDump", Arguments.createArray().apply {
                ByteUtils.createHexDump(response.data).forEach { line ->
                    pushString(line)
                }
            })
        }
    }
    
    /**
     * Convert TagInfo to WritableMap
     */
    fun toWritableMap(tagInfo: TagInfo): WritableMap {
        return Arguments.createMap().apply {
            putString("tagId", tagInfo.tagId)
            putArray("techList", Arguments.createArray().apply {
                tagInfo.techList.forEach { pushString(it) }
            })
        }
    }
    
    /**
     * Convert ChipInfo to WritableMap
     */
    fun toWritableMap(chipInfo: ChipInfo): WritableMap {
        return Arguments.createMap().apply {
            putInt("timeout", chipInfo.timeout)
            putInt("maxTransceiveLength", chipInfo.maxTransceiveLength)
            putBoolean("extendedLengthSupported", chipInfo.extendedLengthSupported)
        }
    }
    
    /**
     * Convert PassportError to WritableMap
     */
    fun toWritableMap(error: PassportError): WritableMap {
        return Arguments.createMap().apply {
            putString("message", error.message)
            putString("type", error.type.name)
            
            // Add phase if it's a ReadError
            if (error is PassportError.ReadError) {
                putString("phase", error.phase)
            }
        }
    }
    
    /**
     * Send progress event
     */
    fun sendProgress(phase: ReadPhase, message: String) {
        sendEvent("onReadProgress", Arguments.createMap().apply {
            putString("phase", phase.name.lowercase())
            putString("message", message)
        })
    }
    
    /**
     * Send error event
     */
    fun sendError(error: PassportError) {
        sendEvent("onError", toWritableMap(error))
    }
    
    /**
     * Send NFC detected event
     */
    fun sendNfcDetected(tagInfo: TagInfo) {
        sendEvent("onNFCDetected", toWritableMap(tagInfo))
    }
    
    /**
     * Send NFC connected event
     */
    fun sendNfcConnected(chipInfo: ChipInfo) {
        sendEvent("onNFCConnected", toWritableMap(chipInfo))
    }
    
    /**
     * Send raw data read event
     */
    fun sendRawDataRead(response: RawResponse) {
        sendEvent("onRawDataRead", toWritableMap(response))
    }
    
    /**
     * Send read complete event
     */
    fun sendReadComplete(phase: String, message: String) {
        sendEvent("onReadComplete", Arguments.createMap().apply {
            putString("phase", phase)
            putString("message", message)
        })
    }
}

