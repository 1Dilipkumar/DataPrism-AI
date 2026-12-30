"""Persistent storage and restart tests for DataPrism AI."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


WORKER = r"""
import json
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from backend.storage_engine import STORAGE_ROOT

assert Path(STORAGE_ROOT).resolve() == Path(
    os.environ["ECLIPSE_STORAGE_DIR"]
).resolve(), "Storage isolation failed."

from backend.main import app

mode = sys.argv[1]
state = json.loads(sys.argv[2])


def identifier(data, keys):

    for key in keys:

        if isinstance(data.get(key), str):
            return data[key]

    for value in data.values():

        if isinstance(value, dict):

            found = identifier(value, keys)

            if found:
                return found

    return None


with TestClient(app) as client:

    def call(method, path, **kwargs):

        response = client.request(
            method, path, **kwargs
        )

        assert response.is_success, (
            f"{method} {path}: "
            f"{response.status_code} {response.text}"
        )

        return response.json()

    if mode == "create":

        csv = (
            "OrderID,City,Quantity\n"
            "1,Hyderabad,10\n"
            "1,Hyderabad,10\n"
            "2,Mumbai,20\n"
            "3,Delhi,30\n"
        )

        uploaded = call(
            "POST",
            "/api/datasets/upload",
            files={
                "file": (
                    "storage-regression.csv",
                    csv.encode(),
                    "text/csv"
                )
            },
            data={
                "remove_duplicates": "true",
                "normalize_missing_tokens": "false"
            }
        )

        dataset_id = identifier(
            uploaded, ("dataset_id", "id")
        )

        assert dataset_id, uploaded

        base = f"/api/datasets/{dataset_id}"

        raw = call(
            "GET",
            base + "/preview?version=raw&limit=10"
        )

        cleaned = call(
            "GET",
            base + "/preview?version=cleaned&limit=10"
        )

        query = call(
            "POST",
            base + "/sql",
            json={
                "sql": (
                    "SELECT COUNT(*), SUM(Quantity) "
                    "FROM dataset"
                )
            }
        )

        rows = query.get("rows")

        if rows is None:
            rows = query.get("result", {}).get("rows")

        assert rows == [[3, 60]], query

        conversation = call(
            "POST",
            "/api/conversations",
            json={
                "title": "Storage regression",
                "dataset_id": dataset_id
            }
        )

        conversation_id = identifier(
            conversation, ("conversation_id", "id")
        )

        assert conversation_id, conversation

        conversation_path = (
            f"/api/conversations/{conversation_id}"
        )

        call(
            "POST",
            conversation_path + "/messages",
            json={
                "question": "How many records are there?"
            }
        )

        saved_conversation = call(
            "GET", conversation_path
        )

        assert "How many records are there?" in json.dumps(
            saved_conversation
        )

        state = {
            "dataset_id": dataset_id,
            "conversation_id": conversation_id,
            "raw": raw,
            "cleaned": cleaned,
            "conversation": saved_conversation
        }

    elif mode == "recover":

        base = f"/api/datasets/{state['dataset_id']}"

        recovered_raw = call(
            "GET",
            base + "/preview?version=raw&limit=10"
        )

        recovered_cleaned = call(
            "GET",
            base + "/preview?version=cleaned&limit=10"
        )

        assert recovered_raw == state["raw"]
        assert recovered_cleaned == state["cleaned"]

        query = call(
            "POST",
            base + "/sql",
            json={
                "sql": (
                    "SELECT COUNT(*), SUM(Quantity) "
                    "FROM dataset"
                )
            }
        )

        rows = query.get("rows")

        if rows is None:
            rows = query.get("result", {}).get("rows")

        assert rows == [[3, 60]], query

        conversation_path = (
            f"/api/conversations/{state['conversation_id']}"
        )

        recovered_conversation = call(
            "GET", conversation_path
        )

        assert recovered_conversation == state["conversation"]

        state = {
            "raw_recovered": True,
            "cleaned_recovered": True,
            "query_correct": True,
            "conversation_recovered": True
        }

    elif mode == "delete":

        call(
            "DELETE",
            f"/api/conversations/{state['conversation_id']}"
        )

        call(
            "DELETE",
            f"/api/datasets/{state['dataset_id']}"
        )

    elif mode == "verify_deleted":

        dataset = client.get(
            f"/api/datasets/{state['dataset_id']}"
        )

        conversation = client.get(
            f"/api/conversations/{state['conversation_id']}"
        )

        assert dataset.status_code == 404, dataset.text
        assert conversation.status_code == 404, conversation.text

        state = {"deletion_persisted": True}

    elif mode == "invalid_identifiers":

        for value in [
            "not-a-uuid",
            "invalid-dataset-identifier"
        ]:

            response = client.get(
                f"/api/datasets/{value}"
            )

            assert response.status_code in {
                400, 404, 422
            }, response.text

        state = {"invalid_identifiers_rejected": True}

print("TEST_RESULT:" + json.dumps(state))
"""


class StorageReliabilityTests(unittest.TestCase):

    def setUp(self):

        self.temp = tempfile.TemporaryDirectory(
            prefix="dataprism-regression-"
        )

        self.addCleanup(self.temp.cleanup)

        self.env = os.environ.copy()

        self.env["ECLIPSE_STORAGE_DIR"] = self.temp.name

    def worker(self, mode, state=None):

        completed = subprocess.run(
            [
                sys.executable,
                "-c",
                WORKER,
                mode,
                json.dumps(state or {})
            ],
            env=self.env,
            capture_output=True,
            text=True,
            timeout=120
        )

        self.assertEqual(
            completed.returncode,
            0,
            completed.stdout + "\n" + completed.stderr
        )

        for line in reversed(
            completed.stdout.splitlines()
        ):

            if line.startswith("TEST_RESULT:"):

                return json.loads(
                    line.removeprefix("TEST_RESULT:")
                )

        self.fail(
            "Worker result missing:\n" + completed.stdout
        )

    def test_01_dataset_and_conversation_restart(self):

        state = self.worker("create")

        recovered = self.worker("recover", state)

        self.assertTrue(recovered["raw_recovered"])
        self.assertTrue(recovered["cleaned_recovered"])
        self.assertTrue(recovered["query_correct"])
        self.assertTrue(recovered["conversation_recovered"])

    def test_02_persistent_deletion(self):

        state = self.worker("create")

        self.worker("delete", state)

        result = self.worker("verify_deleted", state)

        self.assertTrue(result["deletion_persisted"])

    def test_03_invalid_identifiers(self):

        result = self.worker("invalid_identifiers")

        self.assertTrue(
            result["invalid_identifiers_rejected"]
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
