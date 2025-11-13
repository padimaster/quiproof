package com.padimaster.app.passport.features.reading.strategies

import android.util.Log
import com.padimaster.app.passport.domain.models.MrzData
import com.padimaster.app.passport.domain.models.PassportResult
import com.padimaster.app.passport.features.reading.DataGroupReader
import org.jmrtd.PassportService

/**
 * Standard strategy using PassportService with secure messaging
 * 
 * This works for most passports that follow ICAO 9303 standard
 * with proper BAC/PACE authentication and secure messaging.
 */
class StandardPassportStrategy(
    private val service: PassportService
) : ReadingStrategy {
    
    private val logger = Logger("StandardPassportStrategy")
    private val reader = DataGroupReader(service)
    
    override val name: String = "Standard Passport (Secure Messaging)"
    
    override fun readDG1(): PassportResult<MrzData> {
        logger.d("Attempting to read DG1 using standard method...")
        
        // Try to read EF_COM first (optional, just for logging)
        reader.readEFCOM().onSuccess { comBytes ->
            logger.d("EF_COM available (${comBytes.size} bytes)")
        }.onError {
            logger.w("EF_COM not available (this is normal for some cards)")
        }
        
        // Read DG1
        return reader.readDG1()
    }
    
    private class Logger(private val tag: String) {
        fun d(message: String) = Log.d(tag, message)
        fun w(message: String) = Log.w(tag, message)
    }
}

