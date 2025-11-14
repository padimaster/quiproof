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
            
            // Certificate data for frontend validation
            putArray("certificates", Arguments.createArray().apply {
                data.sod.certificates.forEach { cert ->
                    pushString(cert)
                }
            })
            
            if (data.sod.eContent != null) {
                putString("eContent", data.sod.eContent)
            } else {
                putNull("eContent")
            }
            
            // Data group hashes
            putMap("dataGroupHashes", Arguments.createMap().apply {
                data.sod.dataGroupHashes.forEach { (dgNumber, hash) ->
                    putString(dgNumber.toString(), hash)
                }
            })
            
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
            
            // DG11 data (Additional Personal Details) - if available
            if (data.dg11 != null) {
                putMap("dg11", Arguments.createMap().apply {
                    if (data.dg11.fullName != null) putString("fullName", data.dg11.fullName) else putNull("fullName")
                    if (data.dg11.personalNumber != null) putString("personalNumber", data.dg11.personalNumber) else putNull("personalNumber")
                    if (data.dg11.placeOfBirth != null) putString("placeOfBirth", data.dg11.placeOfBirth) else putNull("placeOfBirth")
                    if (data.dg11.dateOfBirth != null) putString("dateOfBirth", data.dg11.dateOfBirth) else putNull("dateOfBirth")
                    if (data.dg11.gender != null) putString("gender", data.dg11.gender) else putNull("gender")
                    if (data.dg11.nationality != null) putString("nationality", data.dg11.nationality) else putNull("nationality")
                    if (data.dg11.residenceAddress != null) putString("residenceAddress", data.dg11.residenceAddress) else putNull("residenceAddress")
                    if (data.dg11.telephone != null) putString("telephone", data.dg11.telephone) else putNull("telephone")
                    if (data.dg11.profession != null) putString("profession", data.dg11.profession) else putNull("profession")
                    if (data.dg11.title != null) putString("title", data.dg11.title) else putNull("title")
                    if (data.dg11.personalSummary != null) putString("personalSummary", data.dg11.personalSummary) else putNull("personalSummary")
                    if (data.dg11.otherNames.isNotEmpty()) {
                        putArray("otherNames", Arguments.createArray().apply {
                            data.dg11.otherNames.forEach { name ->
                                pushString(name)
                            }
                        })
                    } else {
                        putArray("otherNames", Arguments.createArray())
                    }
                    if (data.dg11.rawData != null) putString("rawData", data.dg11.rawData) else putNull("rawData")
                })
            } else {
                putNull("dg11")
            }
            
            // DG12 data (Additional Document Details) - if available
            if (data.dg12 != null) {
                putMap("dg12", Arguments.createMap().apply {
                    if (data.dg12.issuingAuthority != null) putString("issuingAuthority", data.dg12.issuingAuthority) else putNull("issuingAuthority")
                    if (data.dg12.dateOfIssue != null) putString("dateOfIssue", data.dg12.dateOfIssue) else putNull("dateOfIssue")
                    if (data.dg12.nameOfHolder != null) putString("nameOfHolder", data.dg12.nameOfHolder) else putNull("nameOfHolder")
                    if (data.dg12.otherDocumentDetails != null) putString("otherDocumentDetails", data.dg12.otherDocumentDetails) else putNull("otherDocumentDetails")
                    if (data.dg12.taxOrExitRequirements != null) putString("taxOrExitRequirements", data.dg12.taxOrExitRequirements) else putNull("taxOrExitRequirements")
                    if (data.dg12.imageOfFront != null) putString("imageOfFront", data.dg12.imageOfFront) else putNull("imageOfFront")
                    if (data.dg12.imageOfRear != null) putString("imageOfRear", data.dg12.imageOfRear) else putNull("imageOfRear")
                    if (data.dg12.endorsements.isNotEmpty()) {
                        putArray("endorsements", Arguments.createArray().apply {
                            data.dg12.endorsements.forEach { endorsement ->
                                pushString(endorsement)
                            }
                        })
                    } else {
                        putArray("endorsements", Arguments.createArray())
                    }
                    if (data.dg12.rawData != null) putString("rawData", data.dg12.rawData) else putNull("rawData")
                })
            } else {
                putNull("dg12")
            }
            
            // DG14 data (Security Options) - if available
            if (data.dg14 != null) {
                putMap("dg14", Arguments.createMap().apply {
                    putBoolean("paceSupported", data.dg14.paceSupported)
                    if (data.dg14.paceInfo != null) putString("paceInfo", data.dg14.paceInfo) else putNull("paceInfo")
                    putBoolean("chipAuthenticationSupported", data.dg14.chipAuthenticationSupported)
                    if (data.dg14.chipAuthenticationInfo != null) putString("chipAuthenticationInfo", data.dg14.chipAuthenticationInfo) else putNull("chipAuthenticationInfo")
                    putBoolean("activeAuthenticationSupported", data.dg14.activeAuthenticationSupported)
                    if (data.dg14.activeAuthenticationInfo != null) putString("activeAuthenticationInfo", data.dg14.activeAuthenticationInfo) else putNull("activeAuthenticationInfo")
                    putBoolean("terminalAuthenticationSupported", data.dg14.terminalAuthenticationSupported)
                    if (data.dg14.terminalAuthenticationInfo != null) putString("terminalAuthenticationInfo", data.dg14.terminalAuthenticationInfo) else putNull("terminalAuthenticationInfo")
                    if (data.dg14.supportedProtocols.isNotEmpty()) {
                        putArray("supportedProtocols", Arguments.createArray().apply {
                            data.dg14.supportedProtocols.forEach { protocol ->
                                pushString(protocol)
                            }
                        })
                    } else {
                        putArray("supportedProtocols", Arguments.createArray())
                    }
                    if (data.dg14.securityOptions.isNotEmpty()) {
                        putMap("securityOptions", Arguments.createMap().apply {
                            data.dg14.securityOptions.forEach { (key, value) ->
                                putString(key, value)
                            }
                        })
                    } else {
                        putMap("securityOptions", Arguments.createMap())
                    }
                    if (data.dg14.rawData != null) putString("rawData", data.dg14.rawData) else putNull("rawData")
                })
            } else {
                putNull("dg14")
            }
            
            // Raw DG1 and SOD data in base64 (for ZK proof generation)
            if (data.dg1Base64 != null) {
                putString("dg1Base64", data.dg1Base64)
            } else {
                putNull("dg1Base64")
            }
            if (data.sodBase64 != null) {
                putString("sodBase64", data.sodBase64)
            } else {
                putNull("sodBase64")
            }
            
            // Passive authentication results (if available)
            if (data.passiveAuth != null) {
                putMap("passiveAuth", Arguments.createMap().apply {
                    putBoolean("success", data.passiveAuth.success)
                    putBoolean("dataGroupHashesValid", data.passiveAuth.dataGroupHashesValid)
                    // certificateChainValid can be null (deferred to frontend)
                    if (data.passiveAuth.certificateChainValid != null) {
                        putBoolean("certificateChainValid", data.passiveAuth.certificateChainValid)
                    } else {
                        putNull("certificateChainValid")
                    }
                    putBoolean("signatureValid", data.passiveAuth.signatureValid)
                    
                    // DG11 hash verification (done in Kotlin, sent to frontend for transparency)
                    if (data.passiveAuth.dg11HashValid != null) {
                        putBoolean("dg11HashValid", data.passiveAuth.dg11HashValid)
                    } else {
                        putNull("dg11HashValid")
                    }
                    if (data.passiveAuth.dg11HashCalculated != null) {
                        putString("dg11HashCalculated", data.passiveAuth.dg11HashCalculated)
                    } else {
                        putNull("dg11HashCalculated")
                    }
                    if (data.passiveAuth.dg11HashExpected != null) {
                        putString("dg11HashExpected", data.passiveAuth.dg11HashExpected)
                    } else {
                        putNull("dg11HashExpected")
                    }
                    
                    // DG12 hash verification (done in Kotlin, sent to frontend for transparency)
                    if (data.passiveAuth.dg12HashValid != null) {
                        putBoolean("dg12HashValid", data.passiveAuth.dg12HashValid)
                    } else {
                        putNull("dg12HashValid")
                    }
                    if (data.passiveAuth.dg12HashCalculated != null) {
                        putString("dg12HashCalculated", data.passiveAuth.dg12HashCalculated)
                    } else {
                        putNull("dg12HashCalculated")
                    }
                    if (data.passiveAuth.dg12HashExpected != null) {
                        putString("dg12HashExpected", data.passiveAuth.dg12HashExpected)
                    } else {
                        putNull("dg12HashExpected")
                    }
                    
                    // DG14 hash verification (done in Kotlin, sent to frontend for transparency)
                    if (data.passiveAuth.dg14HashValid != null) {
                        putBoolean("dg14HashValid", data.passiveAuth.dg14HashValid)
                    } else {
                        putNull("dg14HashValid")
                    }
                    if (data.passiveAuth.dg14HashCalculated != null) {
                        putString("dg14HashCalculated", data.passiveAuth.dg14HashCalculated)
                    } else {
                        putNull("dg14HashCalculated")
                    }
                    if (data.passiveAuth.dg14HashExpected != null) {
                        putString("dg14HashExpected", data.passiveAuth.dg14HashExpected)
                    } else {
                        putNull("dg14HashExpected")
                    }
                    
                    if (data.passiveAuth.errors.isNotEmpty()) {
                        putArray("errors", Arguments.createArray().apply {
                            data.passiveAuth.errors.forEach { error ->
                                pushString(error)
                            }
                        })
                    } else {
                        putArray("errors", Arguments.createArray())
                    }
                })
            } else {
                putNull("passiveAuth")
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

