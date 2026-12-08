export function shouldTrackCourierLocation({ role, userId, isApproved, isOnline }) {
  return role === "courier" &&
    typeof userId === "string" &&
    userId.trim().length > 0 &&
    isApproved === true &&
    isOnline === true;
}
