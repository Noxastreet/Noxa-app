import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { NoxaAuthField, NoxaAuthScreen, NoxaSocialAuth } from '@/src/components/auth';
import { NoxaButton } from '@/src/components/ui';
import {
  AUTH_CALLBACK_REDIRECT_URI,
  AUTH_EMAIL_RESEND_COOLDOWN_SECONDS,
} from '@/src/lib/authRedirects';
import { supabase } from '@/src/lib/supabase';
import { resetToAuthenticatedApp } from '@/src/navigation/authNavigation';
import { geometry, colors, spacing, typography } from '@/src/theme';

type SignInErrors = {
  email?: string;
  password?: string;
  form?: string;
};

type SignInAuthError = {
  code?: string;
  message?: string;
};

const emailPattern = /^\S+@\S+\.\S+$/;

function isEmailNotConfirmedError(error?: SignInAuthError | null) {
  return error?.code === 'email_not_confirmed' || error?.message === 'Email not confirmed';
}

function getSignInErrorMessage(error?: SignInAuthError | null) {
  if (error?.code === 'invalid_credentials' || error?.message === 'Invalid login credentials') {
    return 'Incorrect email or password.';
  }

  if (isEmailNotConfirmedError(error)) {
    return 'Confirm your email before signing in.';
  }

  if (error?.message === 'Network request failed') {
    return 'Unable to connect. Check your internet connection.';
  }

  return 'Unable to sign in. Please try again.';
}

export default function SignInScreen() {
  const { t } = useLanguage();
  return (
    <NoxaAuthScreen
      footer={
        <View style={styles.footer}>
          <NoxaMotionPressable accessibilityRole="button" onPress={() => router.push('/sign-up')} style={styles.switchButton}>
            <Text style={styles.switchText}>
              {t("Don't have an account? ")}<Text style={styles.switchLink}>{t("Sign Up")}</Text>
            </Text>
          </NoxaMotionPressable>
          <NoxaMotionPressable
            accessibilityRole="button"
            onPress={() => router.push('/forgot-password')}
            style={styles.forgotButton}>
            <Text style={styles.forgotText}>{t("Forgot password?")}</Text>
          </NoxaMotionPressable>
        </View>
      }
      onBack={() => router.back()}
      subtitle={t("Sign in to continue your journey.")}
      title={t("Welcome back.")}>
      <SignInForm />
    </NoxaAuthScreen>
  );
}

function SignInForm() {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<SignInErrors>({});

  useEffect(() => {
    if (secondsRemaining <= 0) return;

    const timer = setInterval(() => {
      setSecondsRemaining((current) => Math.max(0, current - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsRemaining]);

  const validate = () => {
    const nextErrors: SignInErrors = {};

    if (!email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!emailPattern.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!password) {
      nextErrors.password = 'Password is required.';
    } else if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSignIn = async () => {
    if (isLoading || !validate()) {
      return;
    }

    setErrors({});
    setNeedsConfirmation(false);
    setResendMessage(null);
    setIsLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        setNeedsConfirmation(isEmailNotConfirmedError(error));
        setErrors({ form: getSignInErrorMessage(error) });
        return;
      }

      if (data.session) {
        resetToAuthenticatedApp(data.session.user.id);
      }
    } catch (error) {
      setErrors({
        form: getSignInErrorMessage(
          error instanceof Error ? { message: error.message } : null,
        ),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const resendConfirmation = async () => {
    if (isResending || secondsRemaining > 0) return;

    const normalizedEmail = email.trim().toLowerCase();
    if (!emailPattern.test(normalizedEmail)) {
      setErrors({ email: t("Enter a valid email address.") });
      return;
    }

    setIsResending(true);
    setResendMessage(null);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: normalizedEmail,
        options: {
          emailRedirectTo: AUTH_CALLBACK_REDIRECT_URI,
        },
      });

      if (error) {
        setResendMessage(
          error.message.toLowerCase().includes('rate')
            ? t("Please wait before requesting another confirmation email.")
            : t("Unable to resend the confirmation email. Please try again."),
        );
        return;
      }

      setSecondsRemaining(AUTH_EMAIL_RESEND_COOLDOWN_SECONDS);
      setResendMessage('A new confirmation email was sent.');
    } catch {
      setResendMessage('Unable to connect. Check your internet connection and try again.');
    } finally {
      setIsResending(false);
    }
  };

  const resendTitle =
    secondsRemaining > 0 ? t("Resend in {seconds}s", { seconds: String(secondsRemaining) }) : t("Resend confirmation email");

  return (
    <View style={styles.form}>
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="email"
        editable={!isLoading}
        error={errors.email ? t(errors.email) : undefined}
        inputMode="email"
        keyboardType="email-address"
        label={t("Email")}
        onChangeText={(value) => {
          setEmail(value);
          setNeedsConfirmation(false);
          setResendMessage(null);
          setSecondsRemaining(0);
        }}
        placeholder="you@example.com"
        returnKeyType="next"
        textContentType="emailAddress"
        value={email}
      />
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="password"
        editable={!isLoading}
        error={errors.password ? t(errors.password) : undefined}
        label={t("Password")}
        onChangeText={setPassword}
        onTogglePassword={() => setShowPassword((current) => !current)}
        passwordVisible={showPassword}
        placeholder="••••••••"
        returnKeyType="done"
        secureTextEntry={!showPassword}
        textContentType="password"
        value={password}
      />

      {errors.form ? <Text style={styles.formError}>{t(errors.form)}</Text> : null}

      {needsConfirmation ? (
        <View style={styles.confirmationRecovery}>
          <NoxaButton
            disabled={isResending || secondsRemaining > 0}
            fullWidth
            loading={isResending}
            onPress={() => void resendConfirmation()}
            title={resendTitle}
            variant="secondary"
          />
          {resendMessage ? <Text style={styles.resendMessage}>{t(resendMessage)}</Text> : null}
        </View>
      ) : null}

      <View style={styles.submit}>
        <NoxaButton
          disabled={isLoading}
          fullWidth
          loading={isLoading}
          onPress={handleSignIn}
          title={t("Sign In")}
        />
      </View>
      <NoxaSocialAuth />
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 14,
  },
  submit: {
    marginTop: 10,
  },
  formError: {
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.caption,
    fontWeight: '600',
    lineHeight: typography.lineHeight.caption,
  },
  confirmationRecovery: {
    gap: spacing.sm,
  },
  resendMessage: {
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
  },
  switchButton: {
    minHeight: geometry.controlHeight.compact,
    justifyContent: 'center',
  },
  switchText: {
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  switchLink: {
    color: colors.textAccent,
    fontWeight: '600',
  },
  forgotButton: {
    minHeight: geometry.controlHeight.compact,
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  forgotText: {
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: 12,
    fontWeight: '500',
  },
});
