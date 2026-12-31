# Tidewatch API, notes for developers

## Sign in

Every call needs the header `X-Tide-Key`. A key is made in the console under Access. Keys do not expire, but a key that was not used for 180 days is switched off. A call with a wrong key gets status 401, one with a key that lacks the right gets 403.

## Limits

The free plan allows 60 calls a minute and 5,000 a day. Above that the server answers with 429 and the header `Retry-After` in seconds. Wait that long. Do not retry at once, or the block gets longer.

## Read a station

`GET /v2/stations/{id}/levels?from=2026-01-01&step=10m`

The answer is a list of points with `time` in UTC and `level` in centimetres above chart datum. `step` can be 1m, 10m or 1h. One call covers 31 days at most. Use `cursor` to go on.

```js
const res = await fetchLevels({ station: 'BRE-2', from, step: '10m' });
if (res.nextCursor) await fetchLevels({ cursor: res.nextCursor });
```

## Webhooks

Register an address with `createWebhook(url, events)`. Tidewatch signs each message with HMAC-SHA256 in `X-Tide-Signature`. Check it before you trust the body. If your server does not answer within 8 seconds, the message is sent again after 1, 5 and 30 minutes, and then dropped.

## Errors

Every error has a `code` and a `hint`. `STATION_ASLEEP` means that the station sent nothing for six hours: show the last value with its time. `RANGE_TOO_LONG` means more than 31 days were asked for.

## Moving from v1 to v2

Levels were in metres in v1 and are in centimetres in v2. The field `ts` is now `time`. The old version is switched off on 30 November 2026.
