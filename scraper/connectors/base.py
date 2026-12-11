from abc import ABC, abstractmethod
from typing import List


class BaseConnector(ABC):
    name: str = "base"

    @abstractmethod
    def fetch_lessons(self) -> List[dict]:
        """Return a list of normalized lesson dicts ready for db_writer."""
        raise NotImplementedError
