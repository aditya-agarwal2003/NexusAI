import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../store/useAuthStore";
import { api } from "./api";

export function useConsent() {
  const userId = useAuthStore((s) => s.user?.id || s.user?._id);
  const deletionPending = useAuthStore((s) => s.user?.deletionPending);
  return useQuery({
    queryKey: ["consent", userId],
    queryFn: api.getConsent,
    enabled: Boolean(userId) && !deletionPending,
    refetchOnWindowFocus: true,
  });
}
