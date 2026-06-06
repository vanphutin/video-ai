"""Base service class"""
from abc import ABC, abstractmethod
from utils.logger import logger


class BaseService(ABC):
    """Base class for all services - định nghĩa interface chung"""
    
    def __init__(self):
        self.logger = logger
    
    @abstractmethod
    async def execute(self, *args, **kwargs):
        """Execute service operation"""
        pass
    
    def log_info(self, message: str):
        """Log info message"""
        self.logger.info(message)
    
    def log_error(self, message: str, exc: Exception = None):
        """Log error message"""
        self.logger.error(message, exc_info=exc is not None)
    
    def log_debug(self, message: str):
        """Log debug message"""
        self.logger.debug(message)
