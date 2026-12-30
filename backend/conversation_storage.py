
"""Persistent conversation management for DataPrism AI."""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid

from contextlib import contextmanager
from datetime import datetime, timezone

from backend.storage_engine import (
    STORAGE_ROOT,
    initialize_storage,
)


# =========================================================
# CONFIGURATION
# =========================================================

DATABASE_PATH = STORAGE_ROOT / "conversations.sqlite3"

MAX_CONVERSATIONS = 200
MAX_MESSAGES_PER_CONVERSATION = 500
MAX_MESSAGE_LENGTH = 30000
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
MAX_DATABASE_BYTES = 512 * 1024 * 1024

CONVERSATION_LOCK = threading.RLock()


class ConversationStorageError(RuntimeError):
    """Conversation storage operation failed."""


def utc_now():

    return datetime.now(
        timezone.utc
    ).isoformat()


# =========================================================
# DATABASE CONNECTION
# =========================================================

@contextmanager
def database_connection():

    initialize_storage()

    connection = sqlite3.connect(
        DATABASE_PATH,
        timeout=15,
    )

    connection.row_factory = sqlite3.Row

    connection.execute(
        "PRAGMA foreign_keys = ON"
    )

    connection.execute(
        "PRAGMA busy_timeout = 15000"
    )

    try:

        yield connection

        connection.commit()

    except Exception:

        connection.rollback()

        raise

    finally:

        connection.close()


# =========================================================
# DATABASE INITIALIZATION
# =========================================================

def initialize_conversation_storage():

    with CONVERSATION_LOCK:

        with database_connection() as connection:

            connection.execute(
                "PRAGMA journal_mode = WAL"
            )

            connection.executescript("""
                CREATE TABLE IF NOT EXISTS conversations (
                    conversation_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    dataset_id TEXT,
                    dataset_name TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS messages (
                    message_id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    position INTEGER NOT NULL,
                    role TEXT NOT NULL
                        CHECK(role IN ('user', 'assistant')),
                    content TEXT NOT NULL,
                    response_json TEXT,
                    created_at TEXT NOT NULL,

                    FOREIGN KEY(conversation_id)
                        REFERENCES conversations(conversation_id)
                        ON DELETE CASCADE,

                    UNIQUE(conversation_id, position)
                );

                CREATE INDEX IF NOT EXISTS
                    idx_conversation_updated
                ON conversations(updated_at DESC);

                CREATE INDEX IF NOT EXISTS
                    idx_message_conversation
                ON messages(conversation_id, position);
            """)

    return {
        "status": "ready",
        "engine": "SQLite",
        "persistent": True,
    }


# =========================================================
# VALIDATION
# =========================================================

def validate_identifier(identifier):

    try:

        return str(uuid.UUID(str(identifier)))

    except (ValueError, TypeError, AttributeError) as error:

        raise ConversationStorageError(
            "Invalid conversation identifier."
        ) from error


def validate_title(title):

    if not isinstance(title, str):

        raise ConversationStorageError(
            "Conversation title must be text."
        )

    title = " ".join(title.split())

    if not title:

        raise ConversationStorageError(
            "Conversation title cannot be empty."
        )

    if len(title) > 120:

        raise ConversationStorageError(
            "Conversation title exceeds 120 characters."
        )

    return title


def validate_content(content):

    if not isinstance(content, str):

        raise ConversationStorageError(
            "Message content must be text."
        )

    if not content.strip():

        raise ConversationStorageError(
            "Message cannot be empty."
        )

    if len(content) > MAX_MESSAGE_LENGTH:

        raise ConversationStorageError(
            "Message exceeds storage length limit."
        )

    return content


def serialize_response(response):

    if response is None:

        return None

    if not isinstance(response, dict):

        raise ConversationStorageError(
            "Invalid analytical response."
        )

    try:

        payload = json.dumps(
            response,
            ensure_ascii=False,
            allow_nan=False,
        )

    except (TypeError, ValueError) as error:

        raise ConversationStorageError(
            "Analytical response cannot be serialized."
        ) from error

    if len(payload.encode("utf-8")) > MAX_RESPONSE_BYTES:

        raise ConversationStorageError(
            "Analytical response exceeds storage limit."
        )

    return payload


def check_database_capacity(connection):

    page_count = connection.execute(
        "PRAGMA page_count"
    ).fetchone()[0]

    page_size = connection.execute(
        "PRAGMA page_size"
    ).fetchone()[0]

    if page_count * page_size >= MAX_DATABASE_BYTES:

        free_pages = connection.execute(
            "PRAGMA freelist_count"
        ).fetchone()[0]

        if free_pages == 0:

            raise ConversationStorageError(
                "Conversation storage limit reached."
            )


# =========================================================
# CREATE CONVERSATION
# =========================================================

def create_conversation(
    title="New conversation",
    dataset_id=None,
    dataset_name=None,
):

    title = validate_title(title)

    if dataset_id is not None:

        try:

            dataset_id = str(
                uuid.UUID(str(dataset_id))
            )

        except (ValueError, TypeError) as error:

            raise ConversationStorageError(
                "Invalid dataset identifier."
            ) from error

    if dataset_name is not None:

        dataset_name = str(dataset_name)[:255]

    identifier = str(uuid.uuid4())

    timestamp = utc_now()

    with CONVERSATION_LOCK:

        with database_connection() as connection:

            connection.execute("BEGIN IMMEDIATE")

            check_database_capacity(connection)

            count = connection.execute(
                "SELECT COUNT(*) FROM conversations"
            ).fetchone()[0]

            if count >= MAX_CONVERSATIONS:

                raise ConversationStorageError(
                    "Conversation library is full."
                )

            connection.execute("""
                INSERT INTO conversations (
                    conversation_id,
                    title,
                    dataset_id,
                    dataset_name,
                    created_at,
                    updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
            """, (
                identifier,
                title,
                dataset_id,
                dataset_name,
                timestamp,
                timestamp,
            ))

    return get_conversation(identifier)


# =========================================================
# LIST CONVERSATIONS
# =========================================================

def list_conversations():

    with database_connection() as connection:

        rows = connection.execute("""
            SELECT
                c.*,
                (
                    SELECT COUNT(*)
                    FROM messages m
                    WHERE m.conversation_id =
                        c.conversation_id
                ) AS message_count

            FROM conversations c

            ORDER BY c.updated_at DESC
        """).fetchall()

    return [
        dict(row)
        for row in rows
    ]


# =========================================================
# RETRIEVE CONVERSATION
# =========================================================

def get_conversation(conversation_id):

    identifier = validate_identifier(
        conversation_id
    )

    with database_connection() as connection:

        connection.execute("BEGIN")

        conversation = connection.execute("""
            SELECT *
            FROM conversations
            WHERE conversation_id = ?
        """, (identifier,)).fetchone()

        if conversation is None:

            raise KeyError(
                "Conversation not found."
            )

        rows = connection.execute("""
            SELECT *
            FROM messages
            WHERE conversation_id = ?
            ORDER BY position ASC
        """, (identifier,)).fetchall()

    messages = []

    for row in rows:

        item = dict(row)

        payload = item.pop(
            "response_json"
        )

        item["response"] = (
            json.loads(payload)
            if payload is not None
            else None
        )

        messages.append(item)

    return {
        **dict(conversation),
        "message_count": len(messages),
        "messages": messages,
    }


# =========================================================
# SAVE COMPLETE CONVERSATION TURN
# =========================================================

def append_conversation_turn(
    conversation_id,
    question,
    answer,
    response=None,
):

    identifier = validate_identifier(
        conversation_id
    )

    question = validate_content(question)

    answer = validate_content(answer)

    response_json = serialize_response(
        response
    )

    timestamp = utc_now()

    with CONVERSATION_LOCK:

        with database_connection() as connection:

            connection.execute("BEGIN IMMEDIATE")

            check_database_capacity(connection)

            conversation = connection.execute("""
                SELECT *
                FROM conversations
                WHERE conversation_id = ?
            """, (identifier,)).fetchone()

            if conversation is None:

                raise KeyError(
                    "Conversation not found."
                )

            count = connection.execute("""
                SELECT COUNT(*)
                FROM messages
                WHERE conversation_id = ?
            """, (identifier,)).fetchone()[0]

            if count + 2 > MAX_MESSAGES_PER_CONVERSATION:

                raise ConversationStorageError(
                    "Conversation message limit reached. "
                    "Start a new conversation."
                )

            position = connection.execute("""
                SELECT COALESCE(MAX(position), 0)
                FROM messages
                WHERE conversation_id = ?
            """, (identifier,)).fetchone()[0]

            if response is not None:

                if (
                    response.get("dataset_id")
                    != conversation["dataset_id"]
                ):

                    raise ConversationStorageError(
                        "Conversation dataset mismatch."
                    )

            connection.executemany("""
                INSERT INTO messages (
                    message_id,
                    conversation_id,
                    position,
                    role,
                    content,
                    response_json,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, [
                (
                    str(uuid.uuid4()),
                    identifier,
                    position + 1,
                    "user",
                    question,
                    None,
                    timestamp,
                ),
                (
                    str(uuid.uuid4()),
                    identifier,
                    position + 2,
                    "assistant",
                    answer,
                    response_json,
                    timestamp,
                ),
            ])

            title = conversation["title"]

            if count == 0 and title == "New conversation":

                title = " ".join(
                    question.split()
                )

                if len(title) > 80:

                    title = title[:77] + "..."

            connection.execute("""
                UPDATE conversations

                SET title = ?,
                    updated_at = ?

                WHERE conversation_id = ?
            """, (
                title,
                timestamp,
                identifier,
            ))

    return {
        "conversation_id": identifier,
        "status": "saved",
        "message_count": count + 2,
        "title": title,
        "updated_at": timestamp,
    }


# =========================================================
# AI CONTEXT RETRIEVAL
# =========================================================

def get_conversation_history(
    conversation_id,
    limit=6,
):

    identifier = validate_identifier(
        conversation_id
    )

    limit = max(
        1,
        min(int(limit), 20),
    )

    with database_connection() as connection:

        exists = connection.execute("""
            SELECT 1
            FROM conversations
            WHERE conversation_id = ?
        """, (identifier,)).fetchone()

        if exists is None:

            raise KeyError(
                "Conversation not found."
            )

        rows = connection.execute("""
            SELECT role, content, "response_json"

            FROM messages

            WHERE conversation_id = ?

            ORDER BY position DESC

            LIMIT ?
        """, (
            identifier,
            limit,
        )).fetchall()

    import json

    history = []

    for row in reversed(rows):

        item = {
            "role": row["role"],
            "content": row["content"],
        }

        if row["role"] == "assistant":

            raw_response = row["response_json"]

            if raw_response:

                try:
                    response = json.loads(raw_response)
                except (TypeError, ValueError):
                    response = None

                if isinstance(response, dict):

                    sql = response.get("sql")

                    if (
                        response.get("status") == "success"
                        and response.get("intent") == "analysis"
                        and isinstance(sql, str)
                        and sql.strip()
                        and len(sql) <= 12000
                    ):

                        item["analysis_context"] = {
                            "sql": sql,
                            "status": "success",
                            "intent": "analysis",
                            "dataset_id": response.get("dataset_id"),
                        }

        history.append(item)

    return history


# =========================================================
# RENAME CONVERSATION
# =========================================================

def rename_conversation(
    conversation_id,
    title,
):

    identifier = validate_identifier(
        conversation_id
    )

    title = validate_title(title)

    with CONVERSATION_LOCK:

        with database_connection() as connection:

            result = connection.execute("""
                UPDATE conversations

                SET title = ?,
                    updated_at = ?

                WHERE conversation_id = ?
            """, (
                title,
                utc_now(),
                identifier,
            ))

            if result.rowcount == 0:

                raise KeyError(
                    "Conversation not found."
                )

    return {
        "conversation_id": identifier,
        "title": title,
        "status": "renamed",
    }


# =========================================================
# DELETE CONVERSATION
# =========================================================

def delete_conversation(conversation_id):

    identifier = validate_identifier(
        conversation_id
    )

    with CONVERSATION_LOCK:

        with database_connection() as connection:

            result = connection.execute("""
                DELETE FROM conversations
                WHERE conversation_id = ?
            """, (identifier,))

            if result.rowcount == 0:

                raise KeyError(
                    "Conversation not found."
                )

    return {
        "conversation_id": identifier,
        "status": "deleted",
    }


# =========================================================
# STORAGE INFORMATION
# =========================================================

def get_conversation_storage_information():

    with database_connection() as connection:

        conversation_count = connection.execute(
            "SELECT COUNT(*) FROM conversations"
        ).fetchone()[0]

        message_count = connection.execute(
            "SELECT COUNT(*) FROM messages"
        ).fetchone()[0]

    storage_bytes = 0

    for suffix in ["", "-wal", "-shm"]:

        path = DATABASE_PATH.with_name(
            DATABASE_PATH.name + suffix
        )

        if path.exists():

            storage_bytes += path.stat().st_size

    return {
        "status": "success",
        "engine": "SQLite",
        "persistent": True,
        "conversation_count": conversation_count,
        "message_count": message_count,
        "maximum_conversations": MAX_CONVERSATIONS,
        "maximum_messages_per_conversation":
            MAX_MESSAGES_PER_CONVERSATION,
        "storage_bytes": storage_bytes,
        "target_database_limit_bytes":
            MAX_DATABASE_BYTES,
        "local_processing": True,
    }


initialize_conversation_storage()
