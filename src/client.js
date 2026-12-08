const crypto = require('crypto')
const striptags = require('striptags')

const REQUEST_TIMEOUT_MS = 30000
const MAX_SEND_ATTEMPTS = 5

class MatrixError extends Error {
    constructor(status, body) {
        super(`${body.errcode || 'M_UNKNOWN'}: ${body.error || `HTTP ${status}`}`)
        this.httpStatus = status
        this.errcode = body.errcode
        this.retryAfterMs = body.retry_after_ms
    }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

const retryDelayMs = (err, attempt) => {
    if (attempt >= MAX_SEND_ATTEMPTS) return -1
    if (err.errcode === 'M_LIMIT_EXCEEDED' && err.retryAfterMs > 0) return err.retryAfterMs
    if (err.httpStatus && err.httpStatus < 500 && err.httpStatus !== 429) return -1
    return 1000 * 2 ** attempt
}

let sendQueue = Promise.resolve()

const client = {
    request: async function(method, path, body) {
        const res = await fetch(`${process.env.MATRIX_HOMESERVER_URL.replace(/\/+$/, '')}/_matrix/client/v3${path}`, {
            method,
            headers: {
                'Authorization': `Bearer ${process.env.MATRIX_TOKEN}`,
                'Content-Type': 'application/json',
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
            throw new MatrixError(res.status, data)
        }
        return data
    },
    ensureInRoom: async function(roomId) {
        try {
            await client.request('POST', `/join/${encodeURIComponent(roomId)}`, {})
        } catch (ex) {
            console.warn(`Could not join room ${roomId} - ${ex}`)
        }
    },
    init: async function() {
        const rooms = await this.request('GET', '/joined_rooms')
        const joinedRooms = rooms.joined_rooms
        const roomConfigs = process.env.MATRIX_ROOMS.split('|')
        await Promise.all(roomConfigs.map(async roomConfig => {
            const room = roomConfig.split('/')
            if (joinedRooms.indexOf(room[1]) === -1) {
                await this.ensureInRoom(room[1])
            }
        }))
    },
    sendMessage: async function(roomId, content) {
        const txnId = crypto.randomUUID()
        const path = `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${txnId}`
        for (let attempt = 1; ; attempt++) {
            try {
                return await this.request('PUT', path, content)
            } catch (err) {
                const delay = retryDelayMs(err, attempt)
                if (delay < 0) throw err
                console.warn(`Sending to ${roomId} failed (${err}), retrying in ${delay}ms`)
                await sleep(delay)
            }
        }
    },
    sendAlert: async function(roomId, alert) {
        await this.ensureInRoom(roomId)
        const content = {
            'body': striptags(alert),
            'formatted_body': alert,
            'msgtype': 'm.text',
            'format': 'org.matrix.custom.html',
        }
        const result = sendQueue.then(() => this.sendMessage(roomId, content))
        sendQueue = result.catch(() => {})
        return result
    },
}

module.exports = client
