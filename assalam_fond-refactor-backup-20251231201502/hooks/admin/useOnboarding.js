"use client";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/admin/useAuth";
import { authenticatedFetch } from "@/utils/api";

const emptyStatus = {
  completed: false,
  step: 0,
  data: {},
  admin: null,
  loading: true,
  error: null,
};

export function useOnboarding() {
  const [onboardingStatus, setOnboardingStatus] = useState(emptyStatus);
  const { currentAdmin } = useAuth();
  const router = useRouter();
  const { locale } = useParams();

  const fetchOnboardingStatus = useCallback(async () => {
    if (!currentAdmin?.id) {
      setOnboardingStatus({ ...emptyStatus, loading: false });
      return null;
    }

    setOnboardingStatus((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const response = await authenticatedFetch("/api/onboarding/status", {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to load onboarding status");

      const status = result.onboarding;
      setOnboardingStatus({ ...status, loading: false, error: null });
      return status;
    } catch (error) {
      setOnboardingStatus((previous) => ({
        ...previous,
        loading: false,
        error: error.message,
      }));
      return null;
    }
  }, [currentAdmin?.id]);

  const updateOnboardingStatus = useCallback(async (updates) => {
    try {
      const response = await authenticatedFetch("/api/onboarding/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to save onboarding status");

      setOnboardingStatus({ ...result.onboarding, loading: false, error: null });
      return result;
    } catch (error) {
      toast.error(error.message || "Failed to save onboarding progress");
      return null;
    }
  }, []);

  const completeOnboarding = useCallback(async () => {
    const result = await updateOnboardingStatus({ completed: true, step: 100 });
    if (result) router.push(`/${locale}/admin`);
    return result;
  }, [locale, router, updateOnboardingStatus]);

  const updateProgress = useCallback(
    (step, additionalData = {}) =>
      updateOnboardingStatus({
        step: Math.min(Math.max(Number(step) || 0, 0), 100),
        data: {
          ...onboardingStatus.data,
          ...additionalData,
          lastUpdated: new Date().toISOString(),
        },
      }),
    [onboardingStatus.data, updateOnboardingStatus],
  );

  const savePreferences = useCallback(
    (preferences) =>
      updateOnboardingStatus({
        data: {
          ...onboardingStatus.data,
          preferences: { ...onboardingStatus.data.preferences, ...preferences },
        },
      }),
    [onboardingStatus.data, updateOnboardingStatus],
  );

  const skipOnboarding = useCallback(() => completeOnboarding(), [completeOnboarding]);

  useEffect(() => {
    fetchOnboardingStatus();
  }, [fetchOnboardingStatus]);

  return {
    completed: onboardingStatus.completed,
    step: onboardingStatus.step,
    data: onboardingStatus.data,
    admin: onboardingStatus.admin,
    loading: onboardingStatus.loading,
    error: onboardingStatus.error,
    fetchOnboardingStatus,
    updateOnboardingStatus,
    completeOnboarding,
    updateProgress,
    savePreferences,
    skipOnboarding,
    isNewUser: !onboardingStatus.completed && onboardingStatus.step === 0,
    progressPercentage: onboardingStatus.step,
    hasStarted: onboardingStatus.step > 0,
  };
}
