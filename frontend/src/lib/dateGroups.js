export const groupChatsByDate = (chats = []) => {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfToday.getDate() - 1);
  const startOf7DaysAgo = new Date(startOfToday);
  startOf7DaysAgo.setDate(startOfToday.getDate() - 7);

  const groups = {
    Today: [],
    Yesterday: [],
    "Previous 7 Days": [],
    Older: [],
  };

  for (const chat of chats) {
    const d = new Date(chat.updatedAt || chat.createdAt);
    if (d >= startOfToday) {
      groups.Today.push(chat);
    } else if (d >= startOfYesterday) {
      groups.Yesterday.push(chat);
    } else if (d >= startOf7DaysAgo) {
      groups["Previous 7 Days"].push(chat);
    } else {
      groups.Older.push(chat);
    }
  }

  return Object.entries(groups).filter(([, items]) => items.length > 0);
};
