import { io } from "socket.io-client";

const socket = io("https://192.168.1.29:5000");

export default socket;