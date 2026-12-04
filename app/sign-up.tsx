import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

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
  email?: string;
  password?: string;
  submit?: string;
};

const emailPattern = /^\S+@\S+\.\S+$/;

export default function SignUpScreen() {
  const { t } = useLanguage();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  return (
    <NoxaAuthScreen
      footer={
        <NoxaMotionPressable accessibilityRole="button" onPress={() => router.push('/sign-in')} style={styles.switchButton}>
          <Text style={styles.switchText}>
            {pendingEmail ? t("Already confirmed or registered? ") : t("Already have an account? ")}
            <Text style={styles.switchLink}>{t("Sign In")}</Text>
          </Text>
        </NoxaMotionPressable>
      }
      compact
      onBack={() => {
        if (pendingEmail) {
          setPendingEmail(null);
          return;
        }

        router.back();
      }}
      subtitle={
        pendingEmail
          ? `If this is a new NOXA account, check ${pendingEmail} for a confirmation email.`
          : 'Create your account with Apple, Google or email.'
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [socialBusy, setSocialBusy] = useState(false);
  const submitting = useRef(false);
  const busy = isSubmitting || socialBusy;

  const validate = () => {
    const nextErrors: SignUpErrors = {};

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

  const handleCreateAccount = async () => {
    if (submitting.current || socialBusy) {
      return;
    }

    if (!validate()) {
      return;
    }

    submitting.current = true;
    setIsSubmitting(true);
    const normalizedEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: AUTH_CALLBACK_REDIRECT_URI,
          data: { display_name: 'Driver' },
        },
      });

      if (error) {
        const code = error.code;
        setErrors({ submit: code === 'weak_password' ? 'Choose a stronger password.' : code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' ? 'Please wait before trying again.' : 'Unable to create account. Check your details or sign in if you already have an account.' });
        return;
      }

      if (data.session) {
        resetToAuthenticatedApp(data.session.user.id);
        return;
      }

      onConfirmationRequired(normalizedEmail);
    } catch {
      setErrors({ submit: t("Unable to create your account. Please try again.") });
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text style={styles.agreement}>
        {t("By continuing, you confirm you are at least 16 and agree to the NOXA")}{' '}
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
      <NoxaSocialAuth disabled={isSubmitting} onBusyChange={setSocialBusy} placement="first" />
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="email"
        editable={!busy}
        error={errors.email}
        inputMode="email"
        keyboardType="email-address"
        label={t("Email")}
        onChangeText={value => { setEmail(value); setErrors(current => ({ ...current, email: undefined, submit: undefined })); }}
        placeholder="you@example.com"
        returnKeyType="next"
        textContentType="emailAddress"
        value={email}
      />
      <NoxaAuthField
        autoCapitalize="none"
        autoComplete="new-password"
        editable={!busy}
        error={errors.password}
        label={t("Password")}
        accessibilityHint={t("At least 8 characters")}
        onChangeText={value => { setPassword(value); setErrors(current => ({ ...current, password: undefined, submit: undefined })); }}
        onTogglePassword={() => setShowPassword((current) => !current)}
        passwordVisible={showPassword}
        placeholder="••••••••"
        returnKeyType="done"
        onSubmitEditing={() => void handleCreateAccount()}
        secureTextEntry={!showPassword}
        textContentType="newPassword"
        value={password}
      />

      <Text style={styles.passwordHint}>{t("At least 8 characters. Use a strong password.")}</Text>
      {errors.submit ? <Text style={styles.error}>{errors.submit}</Text> : null}

      <View style={styles.submit}>
        <NoxaButton
          disabled={busy}
          fullWidth
          loading={isSubmitting}
          onPress={handleCreateAccount}
          title={t("Create account with email")}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 14,
  },
  passwordHint: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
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
