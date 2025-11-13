package com.padimaster.app.passport.features.reading.strategies

import com.padimaster.app.passport.domain.models.MrzData
import com.padimaster.app.passport.domain.models.PassportResult

/**
 * Strategy interface for reading DG1 from different card types
 * 
 * Different cards (standard passports vs eID cards) may require
 * different methods to read data groups.
 */
interface ReadingStrategy {
    /**
     * Attempt to read DG1 using this strategy
     */
    fun readDG1(): PassportResult<MrzData>
    
    /**
     * Name of the strategy for logging
     */
    val name: String
}

