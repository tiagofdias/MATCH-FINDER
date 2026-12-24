"""Ask again when a server is busy: GitHub's file host answers 503 for a moment under load."""
import asyncio

import httpx

RETRY_AFTER = (2, 8, 20)  # Seconds before each new attempt.


async def get_with_retry(client, url, **options):
    """The first answer that is not a server error, or the last one. The caller checks its status."""
    for wait in (*RETRY_AFTER, None):
        try:
            response = await client.get(url, **options)
            if wait is None or response.status_code < 500 and response.status_code != 429:
                return response
        except httpx.TransportError:
            if wait is None:
                raise
        await asyncio.sleep(wait)
