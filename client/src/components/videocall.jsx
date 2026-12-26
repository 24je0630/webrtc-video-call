
import { useEffect, useRef, useState } from "react";
import socket from "../socket/socket";

function VideoCall({ roomId }) {
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);

    const peerConnectionRef = useRef(null);
    const localStreamRef = useRef(null);
    const remotePeerIdRef = useRef(null);

    const pendingPeersRef = useRef(new Set());
    const offeredPeersRef = useRef(new Set());
    const pendingOfferRef = useRef(null);
    const pendingIceCandidatesRef = useRef([]);

    const [cameraStarted, setCameraStarted] = useState(false);
    const [micOn, setMicOn] = useState(true);
    const [cameraOn, setCameraOn] = useState(true);
    const [callStatus, setCallStatus] = useState("Not started");

    const iceServers = {
        iceServers: [
            { urls: "stun:stun.relay.metered.ca:80" },
            // Add your regenerated Metered TURN configuration here.
        ],
    };

    // Create peer connection
    const createPeerConnection = (peerId) => {
        if (peerConnectionRef.current) {
            peerConnectionRef.current.close();
        }

        remotePeerIdRef.current = peerId;
        pendingIceCandidatesRef.current = [];

        const pc = new RTCPeerConnection(iceServers);

        peerConnectionRef.current = pc;

        // Add local audio and video tracks
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                pc.addTrack(track, localStreamRef.current);
            });
        }

        // Receive remote video
        pc.ontrack = (event) => {
            console.log("Remote track received:", event.track.kind);

            if (remoteVideoRef.current && event.streams[0]) {
                remoteVideoRef.current.srcObject = event.streams[0];
                remoteVideoRef.current.play().catch(console.error);
            }

            setCallStatus("Remote media received");
        };

        // Send ICE candidates
        pc.onicecandidate = (event) => {
            if (event.candidate && remotePeerIdRef.current) {
                socket.emit("ice-candidate", {
                    roomId,
                    target: remotePeerIdRef.current,
                    candidate: event.candidate,
                });
            }
        };

        pc.onconnectionstatechange = () => {
            console.log("Peer connection:", pc.connectionState);

            if (pc.connectionState === "connected") {
                setCallStatus("Connected");
            } else if (pc.connectionState === "failed") {
                setCallStatus("Connection failed. Check TURN configuration.");
            } else if (pc.connectionState === "disconnected") {
                setCallStatus("Peer disconnected");
            }
        };

        pc.oniceconnectionstatechange = () => {
            console.log("ICE state:", pc.iceConnectionState);
        };

        return pc;
    };

    // Process incoming ICE candidates
    const processPendingIceCandidates = async (pc, peerId) => {
        const pending = pendingIceCandidatesRef.current;

        const remaining = [];

        for (const item of pending) {
            if (item.from !== peerId) {
                remaining.push(item);
                continue;
            }

            try {
                await pc.addIceCandidate(
                    new RTCIceCandidate(item.candidate)
                );
            } catch (error) {
                console.error("Pending ICE error:", error);
            }
        }

        pendingIceCandidatesRef.current = remaining;
    };

    // Process an incoming offer
    const handleIncomingOffer = async (offer, from) => {
        if (!localStreamRef.current) {
            console.log("Camera not started. Saving incoming offer.");

            pendingOfferRef.current = { offer, from };
            return;
        }

        try {
            console.log("Processing offer from:", from);

            const pc = createPeerConnection(from);

            await pc.setRemoteDescription(
                new RTCSessionDescription(offer)
            );

            await processPendingIceCandidates(pc, from);

            const answer = await pc.createAnswer();

            await pc.setLocalDescription(answer);

            socket.emit("answer", {
                roomId,
                target: from,
                answer: pc.localDescription,
            });

            setCallStatus("Answer sent");

            console.log("Answer sent to:", from);
        } catch (error) {
            console.error("Offer processing error:", error);
            setCallStatus("Unable to process offer");
        }
    };

    // Create and send an offer
    const makeOffer = async (peerId) => {
        if (
            !localStreamRef.current ||
            offeredPeersRef.current.has(peerId)
        ) {
            return;
        }

        try {
            offeredPeersRef.current.add(peerId);

            console.log("Creating offer for:", peerId);

            const pc = createPeerConnection(peerId);

            const offer = await pc.createOffer();

            await pc.setLocalDescription(offer);

            socket.emit("offer", {
                roomId,
                target: peerId,
                offer: pc.localDescription,
            });

            setCallStatus("Calling...");

            console.log("Offer sent to:", peerId);
        } catch (error) {
            console.error("Offer error:", error);

            offeredPeersRef.current.delete(peerId);

            setCallStatus("Unable to create offer");
        }
    };

    // Start camera and microphone
    const startCamera = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: true,
            });

            localStreamRef.current = stream;

            setCameraStarted(true);
            setMicOn(true);
            setCameraOn(true);

            setCallStatus("Camera and microphone ready");

            console.log("LOCAL STREAM:", stream);
            console.log("VIDEO TRACKS:", stream.getVideoTracks());
            console.log("AUDIO TRACKS:", stream.getAudioTracks());

            // Process an offer that arrived before camera startup
            if (pendingOfferRef.current) {
                const { offer, from } = pendingOfferRef.current;

                pendingOfferRef.current = null;

                await handleIncomingOffer(offer, from);
            }

            // Send offers to users who joined earlier
            for (const peerId of pendingPeersRef.current) {
                await makeOffer(peerId);
            }
        } catch (error) {
            console.error("Camera error name:", error.name);
            console.error("Camera error message:", error.message);
            console.error("Full camera error:", error);

            alert(`${error.name}: ${error.message}`);

            setCallStatus("Unable to access camera or microphone");
        }
    };

    // Attach local stream after video element renders
    useEffect(() => {
        if (cameraStarted && localVideoRef.current && localStreamRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;

            localVideoRef.current.play().catch(console.error);
        }
    }, [cameraStarted]);

    // Socket event listeners
    useEffect(() => {
        const handleUserJoined = (userId) => {
            console.log("User joined:", userId);

            pendingPeersRef.current.add(userId);

            if (localStreamRef.current) {
                makeOffer(userId);
            }
        };

        const handleOffer = async ({ offer, from }) => {
            await handleIncomingOffer(offer, from);
        };

        const handleAnswer = async ({ answer, from }) => {
            try {
                const pc = peerConnectionRef.current;

                if (
                    !pc ||
                    from !== remotePeerIdRef.current
                ) {
                    return;
                }

                await pc.setRemoteDescription(
                    new RTCSessionDescription(answer)
                );

                await processPendingIceCandidates(pc, from);

                console.log("Answer received from:", from);

                setCallStatus("Answer received");
            } catch (error) {
                console.error("Answer processing error:", error);
            }
        };

        const handleIceCandidate = async ({ candidate, from }) => {
            try {
                if (!candidate) return;

                const pc = peerConnectionRef.current;

                if (
                    !pc ||
                    from !== remotePeerIdRef.current ||
                    !pc.remoteDescription
                ) {
                    pendingIceCandidatesRef.current.push({
                        candidate,
                        from,
                    });

                    return;
                }

                await pc.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            } catch (error) {
                console.error("ICE candidate error:", error);
            }
        };

        const handleUserLeft = (userId) => {
            console.log("User left:", userId);

            pendingPeersRef.current.delete(userId);
            offeredPeersRef.current.delete(userId);

            if (remotePeerIdRef.current === userId) {
                peerConnectionRef.current?.close();

                peerConnectionRef.current = null;
                remotePeerIdRef.current = null;
                pendingIceCandidatesRef.current = [];

                if (remoteVideoRef.current) {
                    remoteVideoRef.current.srcObject = null;
                }

                setCallStatus("Other user left");
            }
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
    }, [roomId]);

    // Microphone toggle
    const toggleMic = () => {
        if (!localStreamRef.current) return;

        const newState = !micOn;

        localStreamRef.current.getAudioTracks().forEach((track) => {
            track.enabled = newState;
        });

        setMicOn(newState);
    };

    // Camera toggle
    const toggleCamera = () => {
        if (!localStreamRef.current) return;

        const newState = !cameraOn;

        localStreamRef.current.getVideoTracks().forEach((track) => {
            track.enabled = newState;
        });

        setCameraOn(newState);
    };

    // End call
    const endCall = () => {
        peerConnectionRef.current?.close();

        peerConnectionRef.current = null;
        remotePeerIdRef.current = null;

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                track.stop();
            });

            localStreamRef.current = null;
        }

        if (localVideoRef.current) {
            localVideoRef.current.srcObject = null;
        }

        if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = null;
        }

        pendingPeersRef.current.clear();
        offeredPeersRef.current.clear();
        pendingOfferRef.current = null;
        pendingIceCandidatesRef.current = [];

        setCameraStarted(false);
        setMicOn(true);
        setCameraOn(true);
        setCallStatus("Call ended");
    };

    // Cleanup
    useEffect(() => {
        return () => {
            peerConnectionRef.current?.close();

            localStreamRef.current?.getTracks().forEach((track) => {
                track.stop();
            });
        };
    }, []);

    return (
        <div>
            <h2>Video Call</h2>

            <p>Room ID: {roomId}</p>

            <p>Status: {callStatus}</p>

            {!cameraStarted ? (
                <button onClick={startCamera}>
                    Start Camera
                </button>
            ) : (
                <>
                    <h3>Your Video</h3>

                    <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        style={{ width: "300px" }}
                    />

                    <h3>Remote Video</h3>

                    <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        style={{ width: "300px" }}
                    />

                    <div>
                        <button onClick={toggleMic}>
                            {micOn ? "Mute" : "Unmute"}
                        </button>

                        <button onClick={toggleCamera}>
                            {cameraOn
                                ? "Turn Camera Off"s
                                : "Turn Camera On"}
                        </button>

                        <button onClick={endCall}>
                            End Call
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}

export default VideoCall;
