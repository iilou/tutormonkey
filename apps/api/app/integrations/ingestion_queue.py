from redis import Redis
from rq import Queue
from rq.exceptions import DuplicateJobError

from app.repositories.ingestion_repository import IngestionDelivery

JOB_TIMEOUT_SECONDS = 120
INGESTION_QUEUE_NAME = "tutormonkey-ingestion"


class IngestionQueue:
    def __init__(self, redis: Redis) -> None:
        self.queue = Queue(INGESTION_QUEUE_NAME, connection=redis, serializer="json")

    def dispatch(self, delivery: IngestionDelivery) -> None:
        try:
            self.queue.enqueue(
                "app.workers.ingestion.run",
                str(delivery.job_id),
                delivery.attempt,
                job_id=f"ingestion-{delivery.job_id}-{delivery.attempt}",
                unique=True,
                job_timeout=JOB_TIMEOUT_SECONDS,
                ttl=300,
                result_ttl=60,
                failure_ttl=60,
            )
        except DuplicateJobError:
            return
