// Runs in the Uptime Kuma container. Sets a new password for the first user.
const Database = require("/app/server/database");
const { R } = require("redbean-node");
const User = require("/app/server/model/user");
const { initJWTSecret } = require("/app/server/util-server");
(async () => {
    Database.initDataDir({});
    await Database.connect(false, false, true);
    const user = await R.findOne("user");
    if (!user) throw Error("There is no user.");
    await User.resetPassword(user.id, process.env.V_PASSWORD);
    await initJWTSecret(); // Ends all sessions.
    await Database.close();
    process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
