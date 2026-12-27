
require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const crypto = require("crypto");
const { AccessToken } = require("livekit-server-sdk");

const app = express();
const server = http.createServer(app);

// Configured frontend origins
const allowedOrigins = (
    process.env.FRONTEND_URL || "http://localhost:5173"
)
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""));

// Check whether an origin is allowed
const isAllowedOrigin = (origin, callback) => {
    // Allow requests without an Origin header (Postman, server-to-server)
    if (!origin) {
        return callback(null, true);
    }

    const normalizedOrigin = origin.replace(/\/$/, "");

    // Allow configured frontend URLs
    if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
    }

    // Allow localhost development
    if (/^https?:\/\/localhost(:\d+)?$/.test(normalizedOrigin)) {
        return callback(null, true);
    }

    // Allow local network IPs for mobile testing
    const localNetworkPattern =
        /^http:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/;

    if (localNetworkPattern.test(normalizedOrigin)) {
        return callback(null, true);
    }

    console.log("CORS blocked origin:", origin);

    return callback(new Error("Not allowed by CORS"));
};

// Express CORS
app.use(
    cors({
        origin: isAllowedOrigin,
        methods: ["GET", "POST", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    })
);

app.use(express.json());

// Socket.IO CORS
const io = new Server(server, {
    cors: {
        origin: isAllowedOrigin,
        methods: ["GET", "POST"],
    },
});

// Health check
app.get("/", (req, res) => {
    res.send("WebRTC Video Call Server Running");
});

// Generate LiveKit access token
app.post("/get-token", async (req, res) => {
    try {
        const { roomName, participantName } = req.body;

        if (
            typeof roomName !== "string" ||
            !roomName.trim() ||
            roomName.trim().length > 100
        ) {
            return res.status(400).json({
                error: "Valid room name is required",
            });
        }

        if (
            typeof participantName !== "string" ||
            !participantName.trim() ||
            participantName.trim().length > 50
        ) {
            return res.status(400).json({
                error: "Valid participant name is required",
            });
        }

        if (
            !process.env.LIVEKIT_URL ||
            !process.env.LIVEKIT_API_KEY ||
            !process.env.LIVEKIT_API_SECRET
        ) {
            return res.status(500).json({
                error: "LiveKit environment variables are missing",
            });
        }

        const room = roomName.trim();
        const identity = `participant-${crypto.randomUUID()}`;

        const accessToken = new AccessToken(
            process.env.LIVEKIT_API_KEY,
            process.env.LIVEKIT_API_SECRET,
            {
                identity,
                name: participantName.trim(),
                ttl: "10m",
            }
        );

        accessToken.addGrant({
            roomJoin: true,
            room: room,
            canPublish: true,
            canSubscribe: true,
        });

        const token = await accessToken.toJwt();

        res.json({
            token,
            serverUrl: process.env.LIVEKIT_URL,
            identity,
            participantName: participantName.trim(),
            roomName: room,
        });
    } catch (error) {
        console.error("LIVEKIT TOKEN ERROR:", error);

        res.status(500).json({
            error: "Failed to generate LiveKit token",
        });
    }
});

// Existing Socket.IO functionality
io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join-room", async (roomId, acknowledge) => {
        try {
            if (
                !roomId ||
                typeof roomId !== "string" ||
                !roomId.trim()
            ) {
                if (typeof acknowledge === "function") {
                    acknowledge({
                        success: false,
                        message: "Invalid room ID",
                    });
                }
                return;
            }

            roomId = roomId.trim();

            const previousRoom = socket.data.roomId;

            if (previousRoom) {
                socket.to(previousRoom).emit("user-left", socket.id);
                await socket.leave(previousRoom);
            }

            await socket.join(roomId);
            socket.data.roomId = roomId;

            const clients = await io.in(roomId).fetchSockets();

            const otherUsers = clients
                .filter((client) => client.id !== socket.id)
                .map((client) => client.id);

            socket.emit("room-joined", {
                roomId,
                users: otherUsers,
            });

            socket.to(roomId).emit("user-joined", socket.id);

            console.log(socket.id, "joined room:", roomId);
            console.log("Users in room:", clients.length);

            if (typeof acknowledge === "function") {
                acknowledge({
                    success: true,
                    roomId,
                    users: otherUsers,
                });
            }
        } catch (error) {
            console.error("JOIN ROOM ERROR:", error);

            if (typeof acknowledge === "function") {
                acknowledge({
                    success: false,
                    message: "Failed to join room",
                });
            }
        }
    });

    socket.on("offer", ({ roomId, offer, target } = {}) => {
        if (
            !roomId ||
            socket.data.roomId !== roomId ||
            !offer ||
            !target
        ) return;

        io.to(target).emit("offer", {
            offer,
            from: socket.id,
        });

        console.log("Offer sent:", socket.id, "to", target);
    });

    socket.on("answer", ({ roomId, answer, target } = {}) => {
        if (
            !roomId ||
            socket.data.roomId !== roomId ||
            !answer ||
            !target
        ) return;

        io.to(target).emit("answer", {
            answer,
            from: socket.id,
        });

        console.log("Answer sent:", socket.id, "to", target);
    });

    socket.on("ice-candidate", ({ roomId, candidate, target } = {}) => {
        if (
            !roomId ||
            socket.data.roomId !== roomId ||
            !candidate ||
            !target
        ) return;

        io.to(target).emit("ice-candidate", {
            candidate,
            from: socket.id,
        });
    });

    socket.on("leave-room", async () => {
        const roomId = socket.data.roomId;

        if (roomId) {
            socket.to(roomId).emit("user-left", socket.id);
            await socket.leave(roomId);
            delete socket.data.roomId;

            console.log(socket.id, "left room:", roomId);
        }
    });

    socket.on("disconnect", () => {
        const roomId = socket.data.roomId;

        if (roomId) {
            socket.to(roomId).emit("user-left", socket.id);
        }

        console.log("User disconnected:", socket.id);
    });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
