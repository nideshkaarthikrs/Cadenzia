"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export function useAction<T, V = void>(
  action: (variables: V) => Promise<T>,
  success: string | ((result: T) => string),
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: async (result) => {
      toast.success(typeof success === "function" ? success(result) : success);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(error.message),
  });
}
