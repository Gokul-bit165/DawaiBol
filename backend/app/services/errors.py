class ServiceError(Exception):
    status = 400

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


class NotFound(ServiceError):
    status = 404

    def __init__(self, message: str):
        super().__init__("not_found", message)


class Conflict(ServiceError):
    status = 409


class Invalid(ServiceError):
    status = 422
