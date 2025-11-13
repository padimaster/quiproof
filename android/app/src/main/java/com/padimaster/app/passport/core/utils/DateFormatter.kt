package com.padimaster.app.passport.core.utils

import java.text.SimpleDateFormat
import java.util.*

/**
 * Date formatting utilities for MRZ dates
 */
object DateFormatter {
    
    private val inputFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    private val outputFormat = SimpleDateFormat("yyMMdd", Locale.US)
    
    /**
     * Convert date from YYYY-MM-DD to YYMMDD format
     */
    fun formatToMrz(date: String): String? {
        return try {
            val parsed = inputFormat.parse(date)
            parsed?.let { outputFormat.format(it) }
        } catch (e: Exception) {
            null
        }
    }
    
    /**
     * Validate date format
     */
    fun isValidMrzDate(date: String): Boolean {
        return date.length == 6 && date.all { it.isDigit() }
    }
    
    /**
     * Validate input date format
     */
    fun isValidInputDate(date: String): Boolean {
        return try {
            inputFormat.parse(date) != null
        } catch (e: Exception) {
            false
        }
    }
}

