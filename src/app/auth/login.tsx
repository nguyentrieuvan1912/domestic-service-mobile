import { useAppTheme } from '@/context/ThemeContext';
import { IconSymbol } from '@/components/common/IconSymbol';
import { BrandLogo } from '@/components/common/BrandLogo';
import { BorderRadius, BrandColors, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { readSavedLogins, saveLoginDetails, supportsRememberedLogin } from '@/utils/remembered-login';
import type { LoginRole, SavedLogins } from '@/utils/remembered-login';
import { StaffWelcomeOverlay } from '@/components/common/StaffWelcomeOverlay';
import { WelcomeSweepOverlay } from '@/components/common/WelcomeSweepOverlay';
import { useRouter } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

const ROLE_CONTENT: Record<LoginRole, { title: string; description: string; icon: string }> = {
  CUSTOMER: { title: 'Khách hàng', description: 'Đặt dịch vụ, theo dõi đơn và quản lý ngôi nhà của bạn.', icon: '🏠' },
  STAFF: { title: 'Nhân viên', description: 'Nhận ca phù hợp, quản lý lịch làm và theo dõi thu nhập.', icon: '🧹' },
};

const LoginScrollView = Platform.OS === 'web' ? ScrollView : KeyboardAwareScrollView;
const LoginKeyboardProvider = Platform.OS === 'web' ? Fragment : KeyboardProvider;

export default function LoginScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { login } = useAuth();
  const [role, setRole] = useState<LoginRole>('CUSTOMER');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedLogins['accounts']>({});
  const [isUpdatingSavedLogin, setIsUpdatingSavedLogin] = useState(supportsRememberedLogin);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showWelcome, setShowWelcome] = useState(false);
  const [isAccountFocused, setIsAccountFocused] = useState(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const content = ROLE_CONTENT[role];
  const busy = isLoading || showWelcome || isUpdatingSavedLogin;

  useEffect(() => {
    if (!supportsRememberedLogin) return;
    let active = true;
    void readSavedLogins().then(({ accounts, lastRole }) => {
      if (!active) return;
      setSavedAccounts(accounts);
      const initialRole = lastRole ?? 'CUSTOMER';
      const saved = accounts[initialRole];
      setRole(initialRole);
      setAccount(saved?.identifier ?? '');
      setPassword(saved?.password ?? '');
      setRemember(!!saved);
    }).catch(() => {
      if (active) setErrorMessage('Chưa đọc được thông tin đã ghi nhớ. Bạn có thể nhập lại để đăng nhập.');
    }).finally(() => {
      if (active) setIsUpdatingSavedLogin(false);
    });
    return () => { active = false; };
  }, []);

  const selectRole = (nextRole: LoginRole) => {
    if (busy || nextRole === role) return;
    const saved = savedAccounts[nextRole];
    setRole(nextRole);
    setAccount(saved?.identifier ?? '');
    setPassword(saved?.password ?? '');
    setRemember(!!saved);
    setErrorMessage('');
  };

  const toggleRemember = async () => {
    if (busy) return;
    if (!remember || !savedAccounts[role]) {
      setRemember(!remember);
      return;
    }
    setIsUpdatingSavedLogin(true);
    try {
      await saveLoginDetails(role, null);
      setSavedAccounts(previous => ({ ...previous, [role]: undefined }));
      setRemember(false);
      setErrorMessage('');
    } catch {
      setErrorMessage('Chưa xóa được thông tin đã ghi nhớ. Bạn thử lại nhé.');
    } finally {
      setIsUpdatingSavedLogin(false);
    }
  };

  const goToRoleFlow = useCallback(() => {
    if (role === 'STAFF') router.replace('/staff' as never);
    else router.replace('/(tabs)');
  }, [role, router]);

  const handleLogin = async () => {
    if (busy) return;
    setErrorMessage('');
    if (!account.trim() || !password) { setErrorMessage('Vui lòng nhập email/số điện thoại và mật khẩu.'); return; }
    Keyboard.dismiss();
    setIsLoading(true);
    try {
      const stored = await login(account.trim(), password, role, remember);
      setPassword('');
      setShowWelcome(true);
      if (!stored) Alert.alert('Chưa cập nhật được thông tin ghi nhớ', 'Bạn đã đăng nhập. Thiết bị chưa cập nhật đầy đủ thông tin ghi nhớ.');
    }
    catch (error) { setErrorMessage(error instanceof Error ? error.message : 'Không thể đăng nhập.'); }
    finally { setIsLoading(false); }
  };

  if (showWelcome) {
    return <View style={styles.gradient}>
      {role === 'STAFF' ? <StaffWelcomeOverlay onComplete={goToRoleFlow} /> : <WelcomeSweepOverlay onComplete={goToRoleFlow} />}
    </View>;
  }

  return (
    <View style={styles.gradient}>
      <SafeAreaView style={styles.safeArea}>
        <LoginKeyboardProvider>
          <LoginScrollView
            // Leave room below the account field for the password label and input.
            {...(Platform.OS === 'web' ? {} : { bottomOffset: isAccountFocused ? 100 : 16 })}
            style={styles.keyboardView}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}>
            <View style={styles.brandHeader}>
              <View style={styles.logoCircle}><BrandLogo size={60} /></View>
              <Text style={[styles.brandName, { color: colors.text }]}>CleanMaster</Text>
              <Text style={[styles.brandSlogan, { color: colors.textSecondary }]}>Dịch vụ gia đình tin cậy, chuyên nghiệp</Text>
            </View>

            <View style={styles.roleSwitch}>
              {(Object.keys(ROLE_CONTENT) as LoginRole[]).map((item) => {
                const selected = role === item;
                return <Pressable key={item} disabled={busy} onPress={() => selectRole(item)} style={[styles.roleOption, selected && styles.roleOptionActive]}>
                  <IconSymbol name={ROLE_CONTENT[item].icon} size={22} />
                  <View style={styles.roleCopy}>
                    <Text style={[styles.roleTitle, selected && styles.roleTitleActive]}>{ROLE_CONTENT[item].title}</Text>
                    <Text style={[styles.roleHint, selected && styles.roleHintActive]}>{item === 'CUSTOMER' ? 'Đặt dịch vụ' : 'Nhận và làm ca'}</Text>
                  </View>
                  {selected && <View style={styles.roleCheck}><Text style={styles.roleCheckText}>✓</Text></View>}
                </Pressable>;
              })}
            </View>

            <View style={styles.formCard}>
              <View style={styles.formHeading}>
                <View style={styles.formIcon}><IconSymbol name={content.icon} size={18} /></View>
                <View style={styles.formHeadingCopy}>
                  <Text style={styles.formTitle}>Đăng nhập {content.title}</Text>
                  <Text style={styles.formSubtitle}>{content.description}</Text>
                </View>
              </View>

              {errorMessage ? <View style={styles.errorBox}><Text style={styles.errorText}>⚠️ {errorMessage}</Text></View> : null}

              <Text style={styles.inputLabel}>Số điện thoại hoặc email</Text>
              <View style={styles.inputWrapper}>
                <IconSymbol name="phone" size={18} color={BrandColors.gray400} />
                <TextInput
                  accessibilityLabel="Số điện thoại hoặc email"
                  autoComplete="username"
                  textContentType="username"
                  style={styles.input}
                  value={account}
                  onChangeText={(value) => { setAccount(value); setErrorMessage(''); }}
                  onFocus={() => setIsAccountFocused(true)}
                  onBlur={() => setIsAccountFocused(false)}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordInput.current?.focus()}
                  placeholder="Email hoặc số điện thoại của bạn"
                  placeholderTextColor={BrandColors.gray400}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                />
              </View>

              <Text style={[styles.inputLabel, styles.passwordLabel]}>Mật khẩu</Text>
              <View style={styles.inputWrapper}>
                <IconSymbol name="lock" size={18} color={BrandColors.gray400} />
                <TextInput ref={passwordInput} accessibilityLabel="Mật khẩu" autoComplete="current-password" textContentType="password" style={styles.input} value={password} onChangeText={(value) => { setPassword(value); setErrorMessage(''); }} placeholder="Nhập mật khẩu" placeholderTextColor={BrandColors.gray400} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} editable={!busy} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  hitSlop={8}
                  disabled={busy}
                  onPress={() => setShowPassword(prev => !prev)}
                  style={styles.eyeButton}>
                  <IconSymbol name={showPassword ? 'eyeOff' : 'eye'} size={18} color={BrandColors.gray500} />
                </Pressable>
              </View>

              <View style={styles.optionsRow}>
                {supportsRememberedLogin && (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: remember, disabled: busy }}
                    disabled={busy}
                    onPress={toggleRemember}
                    style={styles.rememberOption}>
                    <View style={[styles.checkbox, remember && styles.checkboxChecked]}>
                      {remember && <IconSymbol name="check" size={14} color="#FFFFFF" />}
                    </View>
                    <Text style={styles.rememberText}>Ghi nhớ đăng nhập</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => Alert.alert('Quên mật khẩu', 'Tính năng khôi phục mật khẩu sẽ gửi mã xác thực tới thông tin tài khoản đã đăng ký.')}><Text style={styles.forgotText}>Quên mật khẩu?</Text></Pressable>
              </View>

              <Pressable style={[styles.submitButton, busy && styles.buttonLoading]} onPress={handleLogin} disabled={busy}>
                {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={styles.submitButtonText}>Đăng nhập {content.title}</Text><Text style={styles.submitArrow}>›</Text></>}
              </Pressable>

              {role === 'CUSTOMER' ? <View style={styles.registerRow}>
                <Text style={styles.registerText}>Chưa có tài khoản? </Text>
                <Pressable onPress={() => router.push('/auth/register')}><Text style={styles.registerLink}>Đăng ký ngay</Text></Pressable>
              </View> : <View style={styles.staffNotice}>
                <IconSymbol name="shield" size={16} color="#0369A1" />
                <Text style={styles.staffNoticeText}>Tài khoản nhân viên do công ty tạo và cấp sau khi hồ sơ được xét duyệt.</Text>
              </View>}
            </View>
          </LoginScrollView>
        </LoginKeyboardProvider>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 }, safeArea: { flex: 1 }, keyboardView: { flex: 1 }, content: { flexGrow: 1, padding: Spacing.four, paddingVertical: 28 },
  brandHeader: { alignItems: 'center', marginBottom: 22 }, logoCircle: { width: 70, height: 70, borderRadius: 24, backgroundColor: '#E8FFF7', alignItems: 'center', justifyContent: 'center', shadowColor: BrandColors.primary, shadowOpacity: 0.18, shadowRadius: 14, elevation: 5 }, brandName: { color: BrandColors.gray900, fontSize: 27, fontWeight: '900', marginTop: 10 }, brandSlogan: { color: BrandColors.gray600, fontSize: 13, marginTop: 3 },
  roleSwitch: { flexDirection: 'row', gap: 10, marginBottom: 14 }, roleOption: { flex: 1, minHeight: 82, borderWidth: 1, borderColor: '#DCE5E8', backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: BorderRadius.lg, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 7 }, roleOptionActive: { borderColor: BrandColors.primary, backgroundColor: '#F0FDFA', shadowColor: BrandColors.primary, shadowOpacity: 0.1, shadowRadius: 8, elevation: 2 }, roleEmoji: { fontSize: 22 }, roleCopy: { flex: 1 }, roleTitle: { fontSize: 13, fontWeight: '800', color: BrandColors.gray700 }, roleTitleActive: { color: '#047857' }, roleHint: { fontSize: 10, color: BrandColors.gray500, marginTop: 3, lineHeight: 13 }, roleHintActive: { color: '#059669' }, roleCheck: { width: 18, height: 18, borderRadius: 9, backgroundColor: BrandColors.primary, alignItems: 'center', justifyContent: 'center' }, roleCheckText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 18, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 18, elevation: 4 }, formHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 }, formIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' }, formHeadingCopy: { flex: 1 }, formTitle: { color: BrandColors.gray900, fontSize: 18, fontWeight: '900' }, formSubtitle: { color: BrandColors.gray600, fontSize: 12, lineHeight: 17, marginTop: 2 },
  errorBox: { backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 14 }, errorText: { color: '#B91C1C', fontSize: 12, lineHeight: 17 }, inputLabel: { color: BrandColors.gray700, fontSize: 12, fontWeight: '800', marginBottom: 7 }, passwordLabel: { marginTop: 14 }, inputWrapper: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderColor: '#D7E0E8', backgroundColor: '#F8FAFC', borderRadius: 13, paddingHorizontal: 12 }, input: { flex: 1, color: BrandColors.gray900, fontSize: 14 }, eyeButton: { padding: 4, alignItems: 'center', justifyContent: 'center' },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 12, minHeight: 44, marginTop: 4, marginBottom: 8 },
  rememberOption: { flexDirection: 'row', flexGrow: 1, alignItems: 'center', gap: 7, minHeight: 44 },
  checkbox: { width: 19, height: 19, borderRadius: 5, borderWidth: 1, borderColor: BrandColors.gray400, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: BrandColors.primary, borderColor: BrandColors.primary },
  rememberText: { flexShrink: 1, color: BrandColors.gray700, fontSize: 12, fontWeight: '700' },
  forgotText: { color: BrandColors.primary, fontSize: 11, fontWeight: '800' },
  submitButton: { minHeight: 52, borderRadius: 14, backgroundColor: BrandColors.primary, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, shadowColor: BrandColors.primary, shadowOpacity: 0.25, shadowRadius: 8, elevation: 3 }, buttonLoading: { opacity: 0.75 }, submitButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' }, submitArrow: { color: '#FFFFFF', fontSize: 27, lineHeight: 28 },
  registerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 17 }, registerText: { color: BrandColors.gray600, fontSize: 12 }, registerLink: { color: BrandColors.primary, fontSize: 12, fontWeight: '900' }, staffNotice: { flexDirection: 'row', gap: 7, alignItems: 'flex-start', marginTop: 15, padding: 10, borderRadius: 10, backgroundColor: '#F0F9FF' }, staffNoticeText: { flex: 1, color: '#075985', fontSize: 11, lineHeight: 16 },
});
