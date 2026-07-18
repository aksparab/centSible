import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Colors } from '../../constants/colors';
import { Profile } from '../../types';

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [fullName, setFullName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [members, setMembers] = useState<Profile[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (!user) return;
      const { data: prof } = await supabase.from('profiles').select('*').eq('id', user.id).single();
      if (prof) { setProfile(prof); setFullName(prof.full_name); }

      const { data: memberData } = await supabase
        .from('group_members').select('group_id, group:groups!group_id(name)').eq('user_id', user.id).single();
      if (!memberData) return;
      setGroupId(memberData.group_id);
      setGroupName((memberData as any).group?.name ?? '');

      const { data: allMembers } = await supabase
        .from('group_members')
        .select('profile:profiles!user_id(id, full_name, email)')
        .eq('group_id', memberData.group_id);
      setMembers((allMembers ?? []).map((m: any) => m.profile).filter(Boolean));
    };
    load();
  }, [user]);

  const handleSaveName = async () => {
    if (!user || !fullName.trim()) return;
    setSavingName(true);
    const { error } = await supabase.from('profiles').update({ full_name: fullName.trim() }).eq('id', user.id);
    setSavingName(false);
    if (error) Alert.alert('Error', error.message);
    else Alert.alert('Saved', 'Your name has been updated.');
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim() || !groupId) {
      Alert.alert('Missing email', 'Enter the email of your roommate.');
      return;
    }
    setLoading(true);
    // Find user by email
    const { data: invitedProfile } = await supabase
      .from('profiles').select('*').eq('email', inviteEmail.trim().toLowerCase()).single();
    if (!invitedProfile) {
      setLoading(false);
      Alert.alert('Not found', 'No account found with that email. Ask your roommate to sign up first.');
      return;
    }
    // Check if already a member
    const { data: existing } = await supabase
      .from('group_members').select('id').eq('group_id', groupId).eq('user_id', invitedProfile.id).single();
    if (existing) {
      setLoading(false);
      Alert.alert('Already a member', `${invitedProfile.full_name} is already in this group.`);
      return;
    }
    const { error } = await supabase.from('group_members').insert({ group_id: groupId, user_id: invitedProfile.id });
    setLoading(false);
    if (error) Alert.alert('Error', error.message);
    else {
      Alert.alert('Done!', `${invitedProfile.full_name} has been added to your household.`);
      setInviteEmail('');
      setMembers(prev => [...prev, invitedProfile]);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Profile */}
      <Text style={styles.sectionTitle}>Your Profile</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Email</Text>
        <Text style={styles.staticValue}>{user?.email}</Text>

        <Text style={styles.label}>Display Name</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Your name"
          />
          <TouchableOpacity
            style={[styles.saveButton, savingName && styles.disabledButton]}
            onPress={handleSaveName}
            disabled={savingName}
          >
            {savingName ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveText}>Save</Text>}
          </TouchableOpacity>
        </View>
      </View>

      {/* Household */}
      <Text style={styles.sectionTitle}>Household: {groupName}</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Members</Text>
        {members.map(m => (
          <View key={m.id} style={styles.memberRow}>
            <Text style={styles.memberAvatar}>{m.full_name.charAt(0).toUpperCase()}</Text>
            <View>
              <Text style={styles.memberName}>{m.full_name}</Text>
              <Text style={styles.memberEmail}>{m.email}</Text>
            </View>
            {m.id === user?.id && <Text style={styles.youBadge}>You</Text>}
          </View>
        ))}

        <Text style={[styles.label, { marginTop: 16 }]}>Add Roommate by Email</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="roommate@email.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={inviteEmail}
            onChangeText={setInviteEmail}
          />
          <TouchableOpacity
            style={[styles.saveButton, loading && styles.disabledButton]}
            onPress={handleInvite}
            disabled={loading}
          >
            {loading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveText}>Add</Text>}
          </TouchableOpacity>
        </View>
      </View>

      {/* Sign Out */}
      <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
        <Text style={styles.signOutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: Colors.text, marginBottom: 10, marginTop: 8 },
  card: {
    backgroundColor: Colors.surface, borderRadius: 14, padding: 16, marginBottom: 16,
    shadowColor: '#000', shadowOpacity: 0.04, shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8, elevation: 2,
  },
  label: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6 },
  staticValue: { fontSize: 15, color: Colors.text, marginBottom: 14 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: 10,
    padding: 10, fontSize: 14, color: Colors.text, backgroundColor: Colors.background,
  },
  saveButton: { backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  disabledButton: { opacity: 0.6 },
  saveText: { color: '#fff', fontWeight: '700' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  memberAvatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.primaryLight,
    textAlign: 'center', lineHeight: 36, color: '#fff', fontWeight: '700', fontSize: 16,
    overflow: 'hidden',
  },
  memberName: { fontSize: 14, fontWeight: '600', color: Colors.text },
  memberEmail: { fontSize: 12, color: Colors.textSecondary },
  youBadge: {
    marginLeft: 'auto', backgroundColor: Colors.primaryLight,
    color: '#fff', fontSize: 11, fontWeight: '700',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  signOutButton: {
    borderWidth: 1, borderColor: Colors.error, borderRadius: 12,
    padding: 14, alignItems: 'center', marginTop: 8,
  },
  signOutText: { color: Colors.error, fontWeight: '700', fontSize: 15 },
});
