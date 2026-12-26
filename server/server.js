
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);

const allowedOrigins = (
    process.env.FRONTEND_URL || "http://localhost:5173"
)
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""));

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
    },
});

app.get("/", (req, res) => {
    res.send("WebRTC Video Call Server Running");
});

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
                    acknowledge({ success: false, message: "Invalid room ID" });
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

    // Forward offer to the intended user.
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

    // Forward answer to the intended user.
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

    // Forward ICE candidates to the intended user.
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
