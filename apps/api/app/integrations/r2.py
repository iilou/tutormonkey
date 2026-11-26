from contextlib import closing

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings

UPLOAD_HEADERS = {"Content-Type": "application/octet-stream", "If-None-Match": "*"}


def configured_r2_storage(settings: Settings) -> "R2Storage | None":
    if not (settings.r2_account_id and settings.r2_access_key_id
            and settings.r2_secret_access_key and settings.r2_bucket_name):
        return None
    return R2Storage(
        settings.r2_account_id, settings.r2_access_key_id.get_secret_value(),
        settings.r2_secret_access_key.get_secret_value(), settings.r2_bucket_name,
    )


class StorageUnavailable(Exception):
    pass


class ObjectMissing(Exception):
    pass


class UnexpectedObjectSize(Exception):
    pass


class R2Storage:
    def __init__(self, account_id: str, access_key: str, secret_key: str, bucket: str) -> None:
        self.bucket = bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
            region_name="auto",
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=3,
                read_timeout=10,
                retries={"mode": "standard", "total_max_attempts": 2},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    def sign_upload(self, key: str, size: int, lifetime: int) -> str:
        return self._presign(
            "put_object", key, lifetime,
            ContentLength=size,
            ContentType=UPLOAD_HEADERS["Content-Type"],
            IfNoneMatch=UPLOAD_HEADERS["If-None-Match"],
        )

    def sign_download(self, key: str) -> str:
        return self._presign("get_object", key, 60)

    def _presign(self, operation: str, key: str, lifetime: int, **params: str | int) -> str:
        try:
            return self.client.generate_presigned_url(
                operation,
                Params={"Bucket": self.bucket, "Key": key, **params},
                ExpiresIn=lifetime,
            )
        except (BotoCoreError, ClientError):
            raise StorageUnavailable() from None

    def delete(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except (BotoCoreError, ClientError):
            raise StorageUnavailable() from None

    def read_upload(self, key: str, expected_size: int) -> bytes:
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=key)
            with closing(response["Body"]) as body:
                if response["ContentLength"] != expected_size:
                    raise UnexpectedObjectSize()
                data = body.read(expected_size + 1)
                if len(data) != expected_size:
                    raise UnexpectedObjectSize()
                return data
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in ("NoSuchKey", "404", "NotFound"):
                raise ObjectMissing() from None
            raise StorageUnavailable() from None
        except BotoCoreError:
            raise StorageUnavailable() from None
