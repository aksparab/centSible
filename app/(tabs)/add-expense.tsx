import { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, Image, ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Colors } from '../../constants/colors';
import { CATEGORIES, ExpenseCategory, Profile } from '../../types';
import { router } from 'expo-router';

export default function AddExpenseScreen() {
  const { user } = useAuth();
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('other');
  const [splitType, setSplitType] = useState<'equal' | 'custom'>('equal');
  const [billImage, setBillImage] = useState<string | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [customSplits, setCustomSplits] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const loadGroup = async () => {
      if (!user) return;
      const { data: memberData } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', user.id)
        .single();
      if (!memberData) return;
      setGroupId(memberData.group_id);

      const { data: allMembers } = await supabase
        .from('group_members')
        .select('profile:profiles!user_id(id, full_name, email)')
        .eq('group_id', memberData.group_id);

      const profiles = (allMembers ?? []).map((m: any) => m.profile).filter(Boolean);
      setMembers(profiles);
      const init: Record<string, string> = {};
      profiles.forEach((p: Profile) => { init[p.id] = ''; });
      setCustomSplits(init);
    };
    loadGroup();
  }, [user]);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo library access to attach bill images.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!result.canceled) setBillImage(result.assets[0].uri);
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow camera access to capture bill images.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!result.canceled) setBillImage(result.assets[0].uri);
  };

  const uploadBillImage = async (uri: string): Promise<string | null> => {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      const fileName = `bills/${user!.id}/${Date.now()}.jpg`;
      const { error } = await supabase.storage.from('bill-images').upload(fileName, blob, { contentType: 'image/jpeg' });
      if (error) return null;
      const { data } = supabase.storage.from('bill-images').getPublicUrl(fileName);
      return data.publicUrl;
    } catch {
      return null;
    }
  };

  const handleSubmit = async () => {
    if (!description.trim() || !amount || !groupId || !user) {
      Alert.alert('Missing fields', 'Please fill in description and amount.');
      return;
    }
    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) {
      Alert.alert('Invalid amount', 'Please enter a valid amount.');
      return;
    }

    setLoading(true);
    try {
      let billImageUrl: string | null = null;
      if (billImage) billImageUrl = await uploadBillImage(billImage);

      const { data: expense, error: expenseError } = await supabase
        .from('expenses')
        .insert({
          group_id: groupId,
          paid_by: user.id,
          amount: totalAmount,
          description: description.trim(),
          category,
          bill_image_url: billImageUrl,
          date: new Date().toISOString(),
        })
        .select()
        .single();

      if (expenseError) throw expenseError;

      // Create splits
      let splits;
      if (splitType === 'equal') {
        const perPerson = totalAmount / members.length;
        splits = members
          .filter(m => m.id !== user.id)
          .map(m => ({ expense_id: expense.id, user_id: m.id, amount_owed: parseFloat(perPerson.toFixed(2)) }));
      } else {
        splits = Object.entries(customSplits)
          .filter(([uid]) => uid !== user.id)
          .map(([uid, val]) => ({ expense_id: expense.id, user_id: uid, amount_owed: parseFloat(val) || 0 }))
          .filter(s => s.amount_owed > 0);
      }

      if (splits.length > 0) {
        const { error: splitsError } = await supabase.from('expense_splits').insert(splits);
        if (splitsError) throw splitsError;
      }

      Alert.alert('Success', 'Expense added!', [{ text: 'OK', onPress: () => {
        setDescription(''); setAmount(''); setBillImage(null); setCategory('other'); setSplitType('equal');
        router.replace('/(tabs)');
      }}]);
    } catch (err: any) {
      Alert.alert('Error', err.message ?? 'Failed to add expense.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.sectionTitle}>Expense Details</Text>

      <Text style={styles.label}>Description</Text>
      <TextInput style={styles.input} placeholder="e.g. Grocery run, Electricity bill" value={description} onChangeText={setDescription} />

      <Text style={styles.label}>Amount ($)</Text>
      <TextInput style={styles.input} placeholder="0.00" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />

      <Text style={styles.label}>Category</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryRow}>
        {CATEGORIES.map(cat => (
          <TouchableOpacity
            key={cat.value}
            style={[styles.categoryChip, category === cat.value && styles.categoryChipActive]}
            onPress={() => setCategory(cat.value)}
          >
            <Text style={styles.categoryIcon}>{cat.icon}</Text>
            <Text style={[styles.categoryLabel, category === cat.value && styles.categoryLabelActive]}>
              {cat.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <Text style={styles.sectionTitle}>Bill Image (optional)</Text>
      <View style={styles.imageRow}>
        <TouchableOpacity style={styles.imageButton} onPress={takePhoto}>
          <Text style={styles.imageButtonText}>📷 Camera</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.imageButton} onPress={pickImage}>
          <Text style={styles.imageButtonText}>🖼 Gallery</Text>
        </TouchableOpacity>
      </View>
      {billImage && (
        <View style={styles.imagePreviewContainer}>
          <Image source={{ uri: billImage }} style={styles.imagePreview} />
          <TouchableOpacity style={styles.removeImage} onPress={() => setBillImage(null)}>
            <Text style={styles.removeImageText}>✕ Remove</Text>
          </TouchableOpacity>
        </View>
      )}

      <Text style={styles.sectionTitle}>Split</Text>
      <View style={styles.splitToggle}>
        <TouchableOpacity
          style={[styles.splitOption, splitType === 'equal' && styles.splitOptionActive]}
          onPress={() => setSplitType('equal')}
        >
          <Text style={[styles.splitOptionText, splitType === 'equal' && styles.splitOptionTextActive]}>Equal</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.splitOption, splitType === 'custom' && styles.splitOptionActive]}
          onPress={() => setSplitType('custom')}
        >
          <Text style={[styles.splitOptionText, splitType === 'custom' && styles.splitOptionTextActive]}>Custom</Text>
        </TouchableOpacity>
      </View>

      {splitType === 'equal' && amount ? (
        <Text style={styles.splitInfo}>
          Each person pays ${(parseFloat(amount) / (members.length || 1)).toFixed(2)}
        </Text>
      ) : null}

      {splitType === 'custom' && members.filter(m => m.id !== user?.id).map(m => (
        <View key={m.id} style={styles.customSplitRow}>
          <Text style={styles.customSplitName}>{m.full_name}</Text>
          <TextInput
            style={styles.customSplitInput}
            placeholder="$0.00"
            keyboardType="decimal-pad"
            value={customSplits[m.id] ?? ''}
            onChangeText={val => setCustomSplits(prev => ({ ...prev, [m.id]: val }))}
          />
        </View>
      ))}

      <TouchableOpacity
        style={[styles.submitButton, loading && styles.submitDisabled]}
        onPress={handleSubmit}
        disabled={loading}
      >
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Add Expense</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: Colors.text, marginTop: 16, marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6 },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: 10,
    padding: 12, fontSize: 15, color: Colors.text,
    backgroundColor: Colors.surface, marginBottom: 16,
  },
  categoryRow: { marginBottom: 4 },
  categoryChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderWidth: 1, borderColor: Colors.border, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 8, marginRight: 8,
    backgroundColor: Colors.surface,
  },
  categoryChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryIcon: { fontSize: 14 },
  categoryLabel: { fontSize: 13, color: Colors.text },
  categoryLabelActive: { color: '#fff', fontWeight: '600' },
  imageRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  imageButton: {
    flex: 1, backgroundColor: Colors.surface, borderWidth: 1,
    borderColor: Colors.border, borderRadius: 10, padding: 12, alignItems: 'center',
  },
  imageButtonText: { fontSize: 14, color: Colors.text },
  imagePreviewContainer: { marginBottom: 12 },
  imagePreview: { width: '100%', height: 180, borderRadius: 10, resizeMode: 'cover' },
  removeImage: { alignSelf: 'flex-end', marginTop: 6 },
  removeImageText: { color: Colors.error, fontSize: 13 },
  splitToggle: { flexDirection: 'row', borderWidth: 1, borderColor: Colors.border, borderRadius: 10, overflow: 'hidden', marginBottom: 12 },
  splitOption: { flex: 1, padding: 12, alignItems: 'center', backgroundColor: Colors.surface },
  splitOptionActive: { backgroundColor: Colors.primary },
  splitOptionText: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  splitOptionTextActive: { color: '#fff' },
  splitInfo: { fontSize: 13, color: Colors.textSecondary, marginBottom: 12 },
  customSplitRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  customSplitName: { flex: 1, fontSize: 14, color: Colors.text },
  customSplitInput: {
    width: 90, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 8, padding: 8, fontSize: 14, textAlign: 'right',
    backgroundColor: Colors.surface,
  },
  submitButton: {
    backgroundColor: Colors.primary, borderRadius: 12,
    padding: 16, alignItems: 'center', marginTop: 24,
  },
  submitDisabled: { opacity: 0.6 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
