import { clerkClient, getAuth } from "@clerk/express";

export const auth = async (req, res, next) => {
    try {
        const { userId } = getAuth(req);

        if (!userId) {
            return res.json({ success: false, message: "Unauthorized" });
        }

        const user = await clerkClient.users.getUser(userId);
        
        //  publicMetadata se plan check karo
        const hasPremiumPlan = user.publicMetadata?.plan === 'premium';

        if (!hasPremiumPlan && user.privateMetadata.free_usage) {
            req.free_usage = user.privateMetadata.free_usage;
        } else {
            await clerkClient.users.updateUserMetadata(userId, {
                privateMetadata: { free_usage: 0 }
            });
            req.free_usage = 0;
        }

        req.plan = hasPremiumPlan ? 'premium' : 'free';
        next();

    } catch (error) {
        res.json({ success: false, message: error.message });
    }
}