export function shouldTrackCourierLocation({ role, userId, isApproved }) {
  return role === "courier" && typeof userId === "string" && userId.length > 0 && isApproved === true;
}
