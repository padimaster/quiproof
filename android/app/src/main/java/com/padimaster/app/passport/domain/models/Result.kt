package com.padimaster.app.passport.domain.models

/**
 * Result type for better error handling
 */
sealed class PassportResult<out T> {
    data class Success<T>(val data: T) : PassportResult<T>()
    data class Error(val error: PassportError) : PassportResult<Nothing>()
    
    inline fun <R> map(transform: (T) -> R): PassportResult<R> = when (this) {
        is Success -> Success(transform(data))
        is Error -> this
    }
    
    inline fun <R> flatMap(transform: (T) -> PassportResult<R>): PassportResult<R> = when (this) {
        is Success -> transform(data)
        is Error -> this
    }
    
    inline fun onSuccess(action: (T) -> Unit): PassportResult<T> {
        if (this is Success) action(data)
        return this
    }
    
    inline fun onError(action: (PassportError) -> Unit): PassportResult<T> {
        if (this is Error) action(error)
        return this
    }
}

sealed class PassportError(
    open val message: String,
    open val type: ErrorType
) {
    data class NfcNotSupported(
        override val message: String = "NFC is not supported on this device"
    ) : PassportError(message, ErrorType.NFC_NOT_SUPPORTED)
    
    data class NfcDisabled(
        override val message: String = "NFC is disabled"
    ) : PassportError(message, ErrorType.NFC_DISABLED)
    
    data class TagNotCompatible(
        override val message: String = "Tag is not ISO-DEP compatible"
    ) : PassportError(message, ErrorType.NOT_ISO_DEP)
    
    data class ConnectionError(
        override val message: String,
        val cause: Throwable? = null
    ) : PassportError(message, ErrorType.CONNECTION_ERROR)
    
    data class AuthenticationError(
        override val message: String,
        val cause: Throwable? = null
    ) : PassportError(message, ErrorType.AUTHENTICATION_ERROR)
    
    data class ReadError(
        override val message: String,
        val phase: String,
        val cause: Throwable? = null
    ) : PassportError(message, ErrorType.READ_ERROR)
    
    data class ValidationError(
        override val message: String,
        val errors: List<String>
    ) : PassportError(message, ErrorType.VALIDATION_ERROR)
    
    data class NoTagDetected(
        override val message: String = "No NFC tag detected. Please scan passport first."
    ) : PassportError(message, ErrorType.NO_TAG)
    
    data class UnknownError(
        override val message: String,
        val cause: Throwable? = null
    ) : PassportError(message, ErrorType.UNKNOWN)
}

enum class ErrorType {
    NFC_NOT_SUPPORTED,
    NFC_DISABLED,
    NOT_ISO_DEP,
    CONNECTION_ERROR,
    AUTHENTICATION_ERROR,
    READ_ERROR,
    VALIDATION_ERROR,
    NO_TAG,
    UNKNOWN
}

enum class ReadPhase {
    CONNECTION,
    AUTHENTICATION,
    READING_DG1,
    READING_DG2,
    READING_DG11,
    READING_DG12,
    READING_DG14,
    READING_SOD,
    PASSIVE_AUTH,
    COMPLETE
}

