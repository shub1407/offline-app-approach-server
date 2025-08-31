const express = require("express")
const cors = require("cors")
const { v4: uuidv4 } = require("uuid")
const jwt = require("jsonwebtoken")

const app = express()
const PORT = process.env.PORT || 3000
const JWT_SECRET =
  process.env.JWT_SECRET || "your-secret-key-change-in-production"

// Middleware
app.use(cors())
app.use(express.json())

// In-memory database (replace with real database in production)
let notes = [
  {
    id: uuidv4(),
    title: "Welcome Note",
    content: "This is your first note!",
    client_id: null,
    created_at: Date.now() - 86400000, // 1 day ago
    updated_at: Date.now() - 86400000,
    version: 1,
    is_deleted: false,
  },
  {
    id: uuidv4(),
    title: "Sample Note",
    content: "Another sample note for testing sync.",
    client_id: null,
    created_at: Date.now() - 43200000, // 12 hours ago
    updated_at: Date.now() - 43200000,
    version: 1,
    is_deleted: false,
  },
]

// Authentication middleware (basic - replace with proper auth in production)
const authenticateToken = (req, res, next) => {
  next()
}

// Utility functions
const logRequest = (method, url, data = null) => {
  console.log(
    `🌐 [${method}] ${url}${
      data ? ` - Data: ${JSON.stringify(data, null, 2)}` : ""
    }`
  )
}

// Routes

// Health check
app.get("/health", (req, res) => {
  logRequest("GET", "/health")
  res.json({
    status: "OK",
    timestamp: new Date().toISOString(),
    notes_count: notes.filter((n) => !n.is_deleted).length,
  })
})

// Get auth token (for testing - replace with proper login)
app.post("/auth/token", (req, res) => {
  logRequest("POST", "/auth/token")

  // In production, validate user credentials here
  const token = jwt.sign(
    { userId: "test-user", username: "testuser" },
    JWT_SECRET,
    { expiresIn: "24h" }
  )

  console.log("✅ Generated auth token")
  res.json({ token, expires_in: "24h" })
})

// GET /notes - Get notes (with optional since parameter for sync)
app.get("/notes", (req, res) => {
  const since = req.query.since ? parseInt(req.query.since) : 0
  logRequest("GET", "/notes", { since: new Date(since).toISOString() })

  const filteredNotes = notes
    .filter((note) => !note.is_deleted && note.updated_at > since)
    .sort((a, b) => b.updated_at - a.updated_at)

  console.log(
    `✅ Returning ${filteredNotes.length} notes modified after ${new Date(
      since
    ).toISOString()}`
  )

  res.json(filteredNotes)
})

// POST /notes - Create new note
app.post("/notes", authenticateToken, (req, res) => {
  logRequest("POST", "/notes", req.body)

  const { title, content, client_id, created_at, updated_at } = req.body

  if (!title || title.trim() === "") {
    console.log("❌ Title is required")
    return res.status(400).json({ error: "Title is required" })
  }

  const newNote = {
    id: uuidv4(), // Server-generated ID (cloud_id)
    title: title.trim(),
    content: content || "",
    client_id: client_id, // Store client's local ID for reference
    created_at: created_at || Date.now(),
    updated_at: updated_at || Date.now(),
    version: 1,
    is_deleted: false,
  }

  notes.push(newNote)

  console.log(
    `✅ Created note with ID: ${newNote.id} (client_id: ${client_id})`
  )

  res.status(201).json(newNote)
})

// PUT /notes/:id - Update existing note
app.put("/notes/:id", authenticateToken, (req, res) => {
  const noteId = req.params.id
  logRequest("PUT", `/notes/${noteId}`, req.body)

  const noteIndex = notes.findIndex(
    (note) => note.id === noteId && !note.is_deleted
  )

  if (noteIndex === -1) {
    console.log(`❌ Note not found: ${noteId}`)
    return res.status(404).json({ error: "Note not found" })
  }

  const { title, content, version } = req.body
  const existingNote = notes[noteIndex]

  // Simple conflict detection
  if (version && existingNote.version > version) {
    console.log(
      `❌ Version conflict for note ${noteId}. Server: ${existingNote.version}, Client: ${version}`
    )
    return res.status(409).json({
      error: "Version conflict",
      server_version: existingNote.version,
      client_version: version,
      server_note: existingNote,
    })
  }

  // Update the note
  const updatedNote = {
    ...existingNote,
    title: title !== undefined ? title.trim() : existingNote.title,
    content: content !== undefined ? content : existingNote.content,
    updated_at: Date.now(),
    version: existingNote.version + 1,
  }

  notes[noteIndex] = updatedNote

  console.log(`✅ Updated note ${noteId}, new version: ${updatedNote.version}`)

  res.json(updatedNote)
})

// DELETE /notes/:id - Delete note
app.delete("/notes/:id", authenticateToken, (req, res) => {
  const noteId = req.params.id
  logRequest("DELETE", `/notes/${noteId}`)

  const noteIndex = notes.findIndex(
    (note) => note.id === noteId && !note.is_deleted
  )

  if (noteIndex === -1) {
    console.log(`❌ Note not found: ${noteId}`)
    return res.status(404).json({ error: "Note not found" })
  }

  // Soft delete - mark as deleted instead of removing
  notes[noteIndex].is_deleted = true
  notes[noteIndex].updated_at = Date.now()
  notes[noteIndex].version += 1

  console.log(`✅ Deleted note ${noteId}`)

  res.status(204).send()
})

// GET /notes/:id - Get single note (for testing)
app.get("/notes/:id", authenticateToken, (req, res) => {
  const noteId = req.params.id
  logRequest("GET", `/notes/${noteId}`)

  const note = notes.find((note) => note.id === noteId && !note.is_deleted)

  if (!note) {
    console.log(`❌ Note not found: ${noteId}`)
    return res.status(404).json({ error: "Note not found" })
  }

  console.log(`✅ Retrieved note ${noteId}`)
  res.json(note)
})

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("❌ Server error:", err)
  res.status(500).json({ error: "Internal server error" })
})

// Handle 404
app.use("*splat", (req, res) => {
  console.log(`❌ Route not found: ${req.method} ${req.originalUrl}`)
  res.status(404).json({ error: "Route not found" })
})

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Notes sync server running on http://localhost:${PORT}`)
  console.log(
    `📊 Server started with ${
      notes.filter((n) => !n.is_deleted).length
    } sample notes`
  )
  console.log(
    `🔐 JWT Secret: ${JWT_SECRET.substring(0, 10)}... (change in production)`
  )
  console.log("\n📋 Available endpoints:")
  console.log("  GET    /health")
  console.log("  POST   /auth/token")
  console.log("  GET    /notes?since=<timestamp>")
  console.log("  POST   /notes")
  console.log("  GET    /notes/:id")
  console.log("  PUT    /notes/:id")
  console.log("  DELETE /notes/:id")
  console.log("\n🧪 Test with:")
  console.log(`  curl http://localhost:${PORT}/health`)
})
