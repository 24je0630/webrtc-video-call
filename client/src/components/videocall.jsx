
import { useCallback, useEffect, useRef, useState } from "react";
import socket from "../socket/socket";

function VideoCall({ roomId }) {
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);

    const peerConnectionRef = useRef(null);
    const localStreamRef = useRef(null);
    const remoteStreamRef = useRef(new MediaStream());

    const remotePeerIdRef = useRef(null);
    const pendingPeersRef = useRef(new Set());
    const pendingOfferRef = useRef(null);
    const pendingIceCandidatesRef = useRef([]);

    const [cameraStarted, setCameraStarted] = useState(false);
    const [micOn, setMicOn] = useState(true);
    const [cameraOn, setCameraOn] = useState(true);
    const [callStatus, setCallStatus] = useState("Not started");

    // Configure STUN and TURN servers here.
    // Add your regenerated Metered TURN configuration locally.
    const iceServers = {
        iceServers: [
            { urls: "stun:stun.relay.metered.ca:80" },
        ],
    };

    const closePeerConnection = useCallback(() => {
        if (peerConnectionRef.current) {
            peerConnectionRef.current.ontrack = null;
            peerConnectionRef.current.onicecandidate = null;
            peerConnectionRef.current.close();
            peerConnectionRef.current = null;
        }

        remoteStreamRef.current = new MediaStream();

        if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = null;
        }
    }, []);

    const createPeerConnection = useCallback((peerId) => {
        if (
            peerConnectionRef.current &&
            remotePeerIdRef.current === peerId
        ) {
            return peerConnectionRef.current;
        }

        closePeerConnection();

        remotePeerIdRef.current = peerId;

        const pc = new RTCPeerConnection(iceServers);

        peerConnectionRef.current = pc;
        remoteStreamRef.current = new MediaStream();

        // Add local audio and video tracks.
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                pc.addTrack(track, localStreamRef.current);
            });
        }

        // Receive remote audio and video.
        pc.ontrack = (event) => {
            console.log("REMOTE TRACK RECEIVED:", event.track.kind);

            const remoteStream = remoteStreamRef.current;

            if (!remoteStream.getTracks().some(
                (track) => track.id === event.track.id
            )) {
                remoteStream.addTrack(event.track);
            }

            if (remoteVideoRef.current) {
                remoteVideoRef.current.srcObject = remoteStream;

                remoteVideoRef.current.play().catch((error) => {
                    console.error("Remote video playback error:", error);
                });
            }

            setCallStatus("Receiving remote media");
        };

        // Send ICE candidates to the other user.
        pc.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit("ice-candidate", {
                    roomId,
                    target: peerId,
                    candidate: event.candidate,
                });
            }
        };

        pc.oniceconnectionstatechange = () => {
            console.log("ICE STATE:", pc.iceConnectionState);

            if (
                pc.iceConnectionState === "connected" ||
                pc.iceConnectionState === "completed"
            ) {
                setCallStatus("Connected");
            } else if (pc.iceConnectionState === "failed") {
                setCallStatus("Connection failed - check TURN");
            } else if (pc.iceConnectionState === "disconnected") {
                setCallStatus("Connection interrupted");
            }
        };

        pc.onconnectionstatechange = () => {
            console.log("CONNECTION STATE:", pc.connectionState);

            if (pc.connectionState === "connected") {
                setCallStatus("Connected");
            } else if (pc.connectionState === "failed") {
                setCallStatus("Connection failed");
            } else if (pc.connectionState === "disconnected") {
                setCallStatus("Disconnected");
            }
        };

        pc.onsignalingstatechange = () => {
            console.log("SIGNALING STATE:", pc.signalingState);
        };

        return pc;
    }, [roomId, closePeerConnection]);

    const processPendingIceCandidates = useCallback(async () => {
        const pc = peerConnectionRef.current;

        if (!pc || !pc.remoteDescription) return;

        const candidates = [...pendingIceCandidatesRef.current];
        pendingIceCandidatesRef.current = [];

        for (const candidate of candidates) {
            try {
                await pc.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            } catch (error) {
                console.error("Pending ICE error:", error);
            }
        }
    }, []);

    const handleIncomingOffer = useCallback(async (offer, from) => {
        try {
            if (!localStreamRef.current) {
                console.log("Camera not started. Saving incoming offer.");

                pendingOfferRef.current = { offer, from };
                remotePeerIdRef.current = from;
                setCallStatus("Waiting for camera");
                return;
            }

            console.log("Incoming offer from:", from);

            const pc = createPeerConnection(from);

            await pc.setRemoteDescription(
                new RTCSessionDescription(offer)
            );

            await processPendingIceCandidates();

            const answer = await pc.createAnswer();

            await pc.setLocalDescription(answer);

            socket.emit("answer", {
                roomId,
                target: from,
                answer: pc.localDescription,
            });

            setCallStatus("Answer sent");
        } catch (error) {
            console.error("Error handling offer:", error);
            setCallStatus("Offer handling failed");
        }
    }, [roomId, createPeerConnection, processPendingIceCandidates]);

    const makeOffer = useCallback(async (peerId) => {
        try {
            if (!localStreamRef.current) {
                pendingPeersRef.current.add(peerId);
                return;
            }

            if (
                peerConnectionRef.current &&
                remotePeerIdRef.current === peerId
            ) {
                return;
            }

            console.log("Creating offer for:", peerId);

            const pc = createPeerConnection(peerId);

            const offer = await pc.createOffer();

            await pc.setLocalDescription(offer);

            socket.emit("offer", {
                roomId,
                target: peerId,
                offer: pc.localDescription,
            });

            setCallStatus("Offer sent");
        } catch (error) {
            console.error("Error creating offer:", error);
            setCallStatus("Offer creation failed");
        }
    }, [roomId, createPeerConnection]);

    // Listen for Socket.IO signaling events.
    useEffect(() => {
        const handleUserJoined = (peerId) => {
            console.log("USER JOINED:", peerId);

            pendingPeersRef.current.add(peerId);

            // The existing user initiates the offer.
            if (localStreamRef.current) {
                makeOffer(peerId);
            }
        };

        const handleOffer = ({ offer, from }) => {
            console.log("OFFER RECEIVED FROM:", from);
            handleIncomingOffer(offer, from);
        };

        const handleAnswer = async ({ answer, from }) => {
            try {
                console.log("ANSWER RECEIVED FROM:", from);

                if (
                    !peerConnectionRef.current ||
                    remotePeerIdRef.current !== from
                ) {
                    console.warn("Answer received from unexpected peer");
                    return;
                }

                await peerConnectionRef.current.setRemoteDescription(
                    new RTCSessionDescription(answer)
                );

                await processPendingIceCandidates();

                setCallStatus("Answer received");
            } catch (error) {
                console.error("Error handling answer:", error);
            }
        };

        const handleIceCandidate = async ({ candidate, from }) => {
            try {
                console.log("ICE CANDIDATE RECEIVED FROM:", from);

                if (
                    remotePeerIdRef.current &&
                    remotePeerIdRef.current !== from
                ) {
                    return;
                }

                const pc = peerConnectionRef.current;

                if (!pc || !pc.remoteDescription) {
                    pendingIceCandidatesRef.current.push(candidate);
                    return;
                }

                await pc.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            } catch (error) {
                console.error("ICE candidate error:", error);
            }
        };

        const handleUserLeft = (peerId) => {
            console.log("USER LEFT:", peerId);

            if (remotePeerIdRef.current === peerId) {
                closePeerConnection();
                remotePeerIdRef.current = null;
                pendingIceCandidatesRef.current = [];
                pendingOfferRef.current = null;

                setCallStatus("Other user left");
            }

            pendingPeersRef.current.delete(peerId);
        };

        socket.on("user-joined", handleUserJoined);
        socket.on("offer", handleOffer);
        socket.on("answer", handleAnswer);
        socket.on("ice-candidate", handleIceCandidate);
        socket.on("user-left", handleUserLeft);

        return () => {
            socket.off("user-joined", handleUserJoined);
            socket.off("offer", handleOffer);
            socket.off("answer", handleAnswer);
            socket.off("ice-candidate", handleIceCandidate);
            socket.off("user-left", handleUserLeft);
        };
    }, [
        handleIncomingOffer,
        makeOffer,
        processPendingIceCandidates,
        closePeerConnection,
    ]);

    // Start local camera and microphone.
    const startCamera = async () => {
        try {
            if (localStreamRef.current) return;

            const stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: true,
            });

            localStreamRef.current = stream;

            console.log("LOCAL STREAM:", stream);
            console.log("VIDEO TRACKS:", stream.getVideoTracks());
            console.log("AUDIO TRACKS:", stream.getAudioTracks());

            if (localVideoRef.current) {
                localVideoRef.current.srcObject = stream;
            }

            setCameraStarted(true);
            setMicOn(true);
            setCameraOn(true);
            setCallStatus("Camera started");

            // Process an offer received before camera startup.
            if (pendingOfferRef.current) {
                const { offer, from } = pendingOfferRef.current;
                pendingOfferRef.current = null;

                await handleIncomingOffer(offer, from);
            } else {
                // Initiate offers to users already waiting.
                const peers = [...pendingPeersRef.current];

                for (const peerId of peers) {
                    await makeOffer(peerId);
                }
            }
        } catch (error) {
            console.error("Camera error:", error);
            setCallStatus("Unable to access camera or microphone");
        }
    };

    // Microphone control.
    const toggleMic = () => {
        if (!localStreamRef.current) return;

        const tracks = localStreamRef.current.getAudioTracks();

        tracks.forEach((track) => {
            track.enabled = !track.enabled;
        });

        setMicOn(tracks.some((track) => track.enabled));
    };

    // Camera control.
    const toggleCamera = () => {
        if (!localStreamRef.current) return;

        const tracks = localStreamRef.current.getVideoTracks();

        tracks.forEach((track) => {
            track.enabled = !track.enabled;
        });

        setCameraOn(tracks.some((track) => track.enabled));
    };

    // End call and release media resources.
    const endCall = () => {
        socket.emit("leave-room");

        closePeerConnection();

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                track.stop();
            });

            localStreamRef.current = null;
        }

        remotePeerIdRef.current = null;
        pendingPeersRef.current.clear();
        pendingIceCandidatesRef.current = [];
        pendingOfferRef.current = null;

        if (localVideoRef.current) {
            localVideoRef.current.srcObject = null;
        }

        setCameraStarted(false);
        setMicOn(true);
        setCameraOn(true);
        setCallStatus("Call ended");
    };

    // Cleanup when component unmounts.
    useEffect(() => {
        return () => {
            closePeerConnection();

            if (localStreamRef.current) {
                localStreamRef.current.getTracks().forEach((track) => {
                    track.stop();
                });

                localStreamRef.current = null;
            }
        };
    }, [closePeerConnection]);

    return (
        <div style={{
            padding: "20px",
            maxWidth: "900px",
            margin: "auto",
            textAlign: "center",
        }}>
            <h2>Video Call</h2>

            <p>
                Room ID: <strong>{roomId}</strong>
            </p>

            <p>
                Call Status: <strong>{callStatus}</strong>
            </p>

            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                gap: "15px",
                marginBottom: "20px",
            }}>
                <div>
                    <h3>Your Video</h3>

                    <video
                        ref={localVideoRef}
                        autoPlay
                        muted
                        playsInline
                        style={{
                            width: "100%",
                            background: "#222",
                            borderRadius: "10px",
                            minHeight: "200px",
                        }}
                    />
                </div>

                <div>
                    <h3>Remote Video</h3>

                    <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        style={{
                            width: "100%",
                            background: "#222",
                            borderRadius: "10px",
                            minHeight: "200px",
                        }}
                    />
                </div>
            </div>

            <div style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: "10px",
            }}>
                {!cameraStarted && (
                    <button onClick={startCamera}>
                        Start Camera
                    </button>
                )}

                {cameraStarted && (
                    <>
                        <button onClick={toggleMic}>
                            {micOn ? "Mute Mic" : "Unmute Mic"}
                        </button>

                        <button onClick={toggleCamera}>
                            {cameraOn ? "Turn Camera Off" : "Turn Camera On"}
                        </button>

                        <button
                            onClick={endCall}
                            style={{
                                background: "#dc2626",
                                color: "white",
                            }}
                        >
                            End Call
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}

export default VideoCall;
