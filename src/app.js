const express = require('express')
const client = require('./client')
const routes = require('./routes')

// Config
require('dotenv').config()

// App
const app = express()
app.use(express.json({ limit: 1048576 })) // 1MiB
// Routes
app.get('/', routes.getRoot)
app.post('/alerts', routes.postAlerts)
// Initialize Matrix client
client.init().then(() => {
    app.listen(process.env.APP_PORT, err => {
        if (err) {
            console.error('failed to listen', err)
            process.exit(1)
        }
        console.log('matrix-alertmanager initialized and ready')
    })
}).catch(e => {
    console.error('initialization failed')
    console.error(e?.message, e?.stack)
})

module.exports = app
