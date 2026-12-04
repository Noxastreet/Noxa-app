import { useLanguage } from '@/src/i18n/language';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { NoxaAuthField, NoxaAuthScreen, NoxaSocialAuth } from '@/src/components/auth';
import { NoxaButton } from '@/src/components/ui';
import {
  AUTH_CALLBACK_REDIRECT_URI,
  AUTH_EMAIL_RESEND_COOLDOWN_SECONDS,
} from '@/src/lib/authRedirects';
import { supabase } from '@/src/lib/supabase';
import { resetToAuthenticatedApp } from '@/src/navigation/authNavigation';
import { geometry, colors, radius, spacing, typography } from '@/src/theme';

type SignUpErrors = {
  displayName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  submit?: string;
};

const emailPattern = /^\S+@\S+\.\S+$/;

export default function SignUpScreen() {
  const { t } = useLanguage();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  return (
    <NoxaAuthScreen
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.push('/sign-in')} style={styles.switchButton}>
          <Text style={styles.switchText}>
            {pendingEmail ? t("Already confirmed or registered? ") : t("Already have an account? ")}
            <Text style={styles.switchLink}>{t("Sign In")}</Text>
          </Text>
        </Pressable>
      }
      onBack={() => {
        if (pendingEmail) {
          setPendingEmail(null);
          return;
        }

        router.back();
      }}
      subtitle={
        pendingEmail
          ? t("If this is a new NOXA account, check {email} for a confirmation email.", { email: pendingEmail })
          : t("Start your automotive journey today.")
      }
      title={pendingEmail ? t("Check your inbox.") : t("Join NOXA.")}>
      {pendingEmail ? (
        <EmailConfirmationPending email={pendingEmail} />
      ) : (
        <SignUpForm onConfirmationRequired={setPendingEmail} />
      )}
    </NoxaAuthScreen>
  );
}

function EmailConfirmationPending({ email }: { email: string }) {
  const { t } = useLanguage();
  const [secondsRemaining, setSecondsRemaining] = useState(AUTH_EMAIL_RESEND_COOLDOWN_SECONDS);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  useEffect(() => {
    if (secondsRemaining <= 0) return;

    const timer = setInterval(() => {
      setSecondsRemaining((current) => Math.max(0, current - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsRemaining]);

  const resendConfirmation = async () => {
    if (isResending || secondsRemaining > 0) return;

    setIsResending(true);
    setResendMessage(null);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: {
          emailRedirectTo: AUTH_CALLBACK_REDIRECT_URI,
        },
      });

      if (error) {
        setResendMessage(
          error.message.toLowerCase().includes('rate')
            ? t("Please wait before requesting another confirmation email.")
            : t("Unable to request another confirmation email. Please try again."),
        );
        return;
      }

      setSecondsRemaining(AUTH_EMAIL_RESEND_COOLDOWN_SECONDS);
      setResendMessage(
        'If this email is waiting for NOXA confirmation, a new message has been requested.',
      );
    } catch {
      setResendMessage('Unable to connect. Check your internet connection and try again.');
    } finally {
      setIsResending(false);
    }
  };

  const resendTitle =
    secondsRemaining > 0
      ? t("Resend in {seconds}s", { seconds: String(secondsRemaining) })
      : t("Resend confirmation email");

  return (
    <View style={styles.confirmationState}>
      <View style={styles.confirmationIcon}>
        <Ionicons color={colors.success} name="mail-outline" size={34} />
      </View>
      <Text style={styles.confirmationTitle}>{t("Confirm on this phone")}</Text>
      <Text style={styles.confirmationText}>
        {t("For a new account, tap “Confirm email address” in the newest NOXA email. The link will return you to NOXA and open your account automatically.")}
      </Text>
      <View style={styles.confirmationAction}>
        <NoxaButton
          disabled={isResending || secondsRemaining > 0}
          fullWidth
          loading={isResending}
          onPress={() => void resendConfirmation()}
          title={resendTitle}
          variant="secondary"
        />
      </View>
      {resendMessage ? <Text style={styles.confirmationMessage}>{t(resendMessage)}</Text> : null}
    </View>
  );
}

function SignUpForm({
  onConfirmationRequired,
}: {
  onConfirmationRequired: (email: string) => void;
}) {
  const { t } = useLanguage();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const nextErrors: SignUpErrors = {};

    if (!displayName.trim()) {
      nextErrors.displayName = 'Display name is required.';
    }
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
    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Confirm your password.';
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords must match.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleCreateAccount = async () => {
    if (isSubmitting) {
      return;
    }

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    const normalizedEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: AUTH_CALLBACK_REDIRECT_URI,
          data: {
            display_name: displayName.trim(),
          },
        },
      });

      if (error) {
        setErrors({ submit: error.message });
        return;
      }

      if (data.session) {
        resetToAuthenticatedApp(data.session.user.id);
        return;
      }

      if (data.user) {
        onConfirmationRequired(normalizedEmail);
      }
    } catch {
      setErrors({ submit: t("Unable to create your account. Please try again.") });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.form}>
      <NoxaAuthField
        editable={!isSubmitting}
        error={errors.displayName ? t(errors.displayName) : undefined}
        label={t("Full Name")}
        onChangeText={setDisplayName}
        placeholder="Matteo Romano"
        returnKeyType="next"
        textContentType="name"
        value={displayName}
      />
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="email"
        editable={!isSubmitting}
        error={errors.email ? t(errors.email) : undefined}
        inputMode="email"
        keyboardType="email-address"
        label={t("Email")}
        onChangeText={setEmail}
        placeholder="you@example.com"
        returnKeyType="next"
        textContentType="emailAddress"
        value={email}
      />
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="new-password"
        editable={!isSubmitting}
        error={errors.password ? t(errors.password) : undefined}
        label={t("Password")}
        onChangeText={setPassword}
        onTogglePassword={() => setShowPassword((current) => !current)}
        passwordVisible={showPassword}
        placeholder="••••••••"
        returnKeyType="next"
        secureTextEntry={!showPassword}
        textContentType="newPassword"
        value={password}
      />
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="new-password"
        editable={!isSubmitting}
        error={errors.confirmPassword ? t(errors.confirmPassword) : undefined}
        label={t("Confirm Password")}
        onChangeText={setConfirmPassword}
        onTogglePassword={() => setShowPassword((current) => !current)}
        passwordVisible={showPassword}
        placeholder="••••••••"
        returnKeyType="done"
        secureTextEntry={!showPassword}
        textContentType="newPassword"
        value={confirmPassword}
      />

      <Text style={styles.agreement}>
        {t("By creating an account, you confirm you are at least 16 and agree to the NOXA")}{' '}
        <Text
          accessibilityRole="link"
          onPress={() => router.push('/terms-of-service')}
          style={styles.agreementLink}>
          {t("Terms of Service")}
        </Text>{' '}
        {t("and")}{' '}
        <Text
          accessibilityRole="link"
          onPress={() => router.push('/privacy-policy')}
          style={styles.agreementLink}>
          {t("Privacy Policy")}
        </Text>
        .
      </Text>
      {errors.submit ? <Text style={styles.error}>{t(errors.submit)}</Text> : null}

      <View style={styles.submit}>
        <NoxaButton
          disabled={isSubmitting}
          fullWidth
          loading={isSubmitting}
          onPress={handleCreateAccount}
          title={t("Create Account")}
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
  agreement: {
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.body,
    fontSize: 11,
    lineHeight: 17,
  },
  agreementLink: {
    color: colors.textAccent,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  error: {
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.caption,
    fontWeight: '600',
    lineHeight: typography.lineHeight.caption,
  },
  confirmationState: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  confirmationIcon: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.3)',
    backgroundColor: 'rgba(48,209,88,0.12)',
  },
  confirmationTitle: {
    marginTop: spacing.lg,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.title,
    fontWeight: '800',
    lineHeight: typography.lineHeight.title,
    textAlign: 'center',
  },
  confirmationText: {
    maxWidth: 310,
    marginTop: spacing.sm,
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.body,
    lineHeight: typography.lineHeight.body,
    textAlign: 'center',
  },
  confirmationAction: {
    width: '100%',
    maxWidth: 320,
    marginTop: spacing.xl,
  },
  confirmationMessage: {
    maxWidth: 310,
    marginTop: spacing.sm,
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
    textAlign: 'center',
  },
  submit: {
    marginTop: 10,
  },
  switchButton: {
    minHeight: geometry.controlHeight.compact,
    alignItems: 'center',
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
});
