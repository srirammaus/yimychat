"""Provider limits intersected with observed connection support."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Profile:
    channel: str
    ready_status: str
    modes: dict[str, str]

    def resolve(self, observed):
        return {key: mode if observed.get(key) == mode else "unavailable"
                for key, mode in self.modes.items()}
