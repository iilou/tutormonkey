import logging
from contextlib import closing

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings

UPLOAD_HEADERS = {"Content-Type": "application/octet-stream", "If-None-Match": "*"}
DOWNLOAD_URL_SECONDS = 60

logger = logging.getLogger(__name__)


class StorageError(Exception):
    pass


class FileMissing(StorageError):
    pass


client = boto3.client(
    "s3",
    endpoint_url=settings.storage_url,
    region_name="auto",
    aws_access_key_id=settings.r2_access_key_id,
    aws_secret_access_key=settings.r2_secret_access_key.get_secret_value(),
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


def sign_upload_url(key: str, size: int) -> str:
    params = {
        "Bucket": settings.r2_bucket_name,
        "Key": key,
        "ContentLength": size,
        "ContentType": UPLOAD_HEADERS["Content-Type"],
        "IfNoneMatch": UPLOAD_HEADERS["If-None-Match"],
    }
    try:
        return client.generate_presigned_url("put_object", Params=params, ExpiresIn=settings.upload_url_ttl_seconds)
    except (BotoCoreError, ClientError):
        raise StorageError() from None


def sign_download_url(key: str, expires_in: int = DOWNLOAD_URL_SECONDS) -> str:
    params = {"Bucket": settings.r2_bucket_name, "Key": key}
    try:
        return client.generate_presigned_url("get_object", Params=params, ExpiresIn=expires_in)
    except (BotoCoreError, ClientError):
        raise StorageError() from None


def read_file(key: str, max_bytes: int) -> bytes:
    try:
        response = client.get_object(Bucket=settings.r2_bucket_name, Key=key)
        with closing(response["Body"]) as body:
            return body.read(max_bytes + 1)
    except ClientError as error:
        error_code = error.response.get("Error", {}).get("Code")
        if error_code in ("NoSuchKey", "404", "NotFound"):
            raise FileMissing() from None
        raise StorageError() from None
    except BotoCoreError:
        raise StorageError() from None


def write_file(key: str, data: bytes, content_type: str) -> None:
    try:
        client.put_object(Bucket=settings.r2_bucket_name, Key=key, Body=data, ContentType=content_type)
    except (BotoCoreError, ClientError):
        raise StorageError() from None


def delete_file(key: str) -> None:
    try:
        client.delete_object(Bucket=settings.r2_bucket_name, Key=key)
    except (BotoCoreError, ClientError):
        raise StorageError() from None


def delete_quietly(key: str) -> None:
    try:
        delete_file(key)
    except StorageError:
        logger.warning("Couldn't delete the stored file %s.", key)
