from contextlib import closing

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

UPLOAD_HEADERS = {"Content-Type": "application/octet-stream", "If-None-Match": "*"}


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
        try:
            return self.client.generate_presigned_url(
                "put_object",
                Params={
                    "Bucket": self.bucket,
                    "Key": key,
                    "ContentLength": size,
                    "ContentType": UPLOAD_HEADERS["Content-Type"],
                    "IfNoneMatch": UPLOAD_HEADERS["If-None-Match"],
                },
                ExpiresIn=lifetime,
            )
        except (BotoCoreError, ClientError):
            raise StorageUnavailable() from None

    def sign_download(self, key: str) -> str:
        try:
            return self.client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self.bucket, "Key": key},
                ExpiresIn=60,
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
