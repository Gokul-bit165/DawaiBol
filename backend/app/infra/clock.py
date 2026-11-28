"""Time. Stored as UTC, scheduled and shown in India Standard Time (no DST)."""

from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30), "IST")


class Clock:
    def now(self) -> datetime:
        return datetime.now(timezone.utc)


def stamp(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat(timespec="seconds")


def local_date(moment: datetime) -> str:
    return moment.astimezone(IST).date().isoformat()
