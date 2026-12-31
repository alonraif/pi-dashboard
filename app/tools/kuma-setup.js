// Runs in the Uptime Kuma container. Creates the admin user and the first checks through the API of Uptime Kuma.
const { io } = require("socket.io-client");
const socket = io("ws://localhost:3001", { transports: ["websocket"] });
const call = (...args) => new Promise((ok, no) => {
    setTimeout(() => no(Error("No answer to " + args[0])), 40000);
    socket.emit(...args, (r) => (typeof r === "object" && !r.ok ? no(Error(r.msg)) : ok(r)));
});
const stop = (e) => { console.error(e.message); process.exit(1); };
setTimeout(() => stop(Error("Uptime Kuma gives no answer.")), 150000);
socket.once("connect", async () => {
    try {
        await new Promise((r) => setTimeout(r, 4000)); // The server adds its functions a short time after the connection.
        const password = process.env.V_PASSWORD;
        if (await call("needSetup")) await call("setup", "admin", password);
        await call("login", { username: "admin", password, token: "" });
        const ping = { type: "ping", interval: 60, retryInterval: 60, resendInterval: 0, maxretries: 2, notificationIDList: {},
            accepted_statuscodes: ["200-299"], conditions: [], timeout: 48, packetSize: 56, ping_count: 1, ping_numeric: true, ping_per_request_timeout: 2 };
        await call("add", { ...ping, name: "Internet", hostname: "9.9.9.9" });
        if (process.env.GATEWAY) await call("add", { ...ping, name: "Router", hostname: process.env.GATEWAY });
        console.log("The user and the checks are ready.");
        process.exit(0);
    } catch (e) { stop(e); }
});
