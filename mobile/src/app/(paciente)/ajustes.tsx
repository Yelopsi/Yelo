import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Linking,
  Image,
  Pressable,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRootNavigation, useRouter } from 'expo-router';
import YeloScrollView from '../../components/YeloScrollView';
import ProfileSwitcherModal from '../../components/ProfileSwitcherModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import api from '../../services/api';
import { resolvePhotoUrl } from '../../utils/imageUrl';
import { logoutToHome } from '../../utils/navigation';

export default function AjustesHubScreen() {
  const router = useRouter();
  const rootNavigation = useRootNavigation();
  const { user, signOut, updateUser, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [switcherVisible, setSwitcherVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  const [nome, setNome] = useState(user?.nome || '');
  const [email, setEmail] = useState(user?.email || '');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    if (user?.nome) setNome(user.nome);
    if (user?.email) setEmail(user.email);
  }, [user?.nome, user?.email]);

  const handlePickAndUploadPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setIsUploadingPhoto(true);
        showToast('Enviando foto...', 'info');

        const formData = new FormData();
        formData.append('foto', {
          uri: asset.uri,
          name: asset.fileName || 'patient_photo.jpg',
          type: asset.mimeType || 'image/jpeg',
        } as any);

        const res = await api.post('/api/patients/me/foto', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });

        if (res.data?.fotoUrl) {
          await updateUser({ fotoUrl: res.data.fotoUrl });
          showToast('Foto atualizada com sucesso!', 'success');
        }
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Não foi possível atualizar a foto.', 'error');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleConfirmLogout = async () => {
    setIsSigningOut(true);
    try {
      await logoutToHome(signOut, router, rootNavigation);
    } finally {
      setIsSigningOut(false);
      setLogoutModalVisible(false);
    }
  };

  const handleSaveProfile = async () => {
    const cleanNome = nome.trim();
    const cleanEmail = email.trim();
    if (!cleanNome || !cleanEmail) {
      showToast('Preencha nome e e-mail.', 'error');
      return;
    }

    try {
      setIsSaving(true);
      const res = await api.put('/api/patients/me', {
        nome: cleanNome,
        email: cleanEmail,
      });
      await updateUser({
        nome: res.data?.patient?.nome || cleanNome,
        email: res.data?.patient?.email || cleanEmail,
      });
      showToast('Seus dados foram atualizados!', 'success');
      setEditModalVisible(false);
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Falha ao atualizar dados.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSavePassword = async () => {
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      showToast('Informe sua senha atual e uma nova senha com pelo menos 6 caracteres.', 'error');
      return;
    }

    try {
      setIsSavingPassword(true);
      await api.put('/api/patients/me/password', {
        senha_atual: currentPassword,
        nova_senha: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setPasswordModalVisible(false);
      showToast('Senha alterada com sucesso!', 'success');
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Não foi possível alterar sua senha.', 'error');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword.trim()) {
      showToast('Informe sua senha (ou digite EXCLUIR se entrou pelo Google).', 'info');
      return;
    }

    try {
      setIsDeleting(true);
      const res = await api.delete('/api/patients/me', { data: { senha: deletePassword.trim() } });
      setDeleteModalVisible(false);
      setDeletePassword('');
      showToast(res.data?.message || 'Sua conta foi removida com sucesso.', 'success');
      await logoutToHome(signOut, router, rootNavigation);
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Não foi possível excluir sua conta.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSupportWhatsApp = () => {
    const msg = encodeURIComponent('Olá! Sou paciente na Yelo e gostaria de falar com a equipe de suporte.');
    Linking.openURL(`https://wa.me/5511988887723?text=${msg}`).catch(() => {
      showToast('Fale com a gente em oi@yelopsi.com.br', 'info');
    });
  };

  return (
    <View className="flex-1 bg-[#f9fafb]">
      <YeloScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 130 }}
        showsVerticalScrollIndicator={false}
        onRefreshAction={async () => {
          await refreshUser();
        }}
      >
        {/* HEADER DA PÁGINA (Padrão Psi Dashboard) */}
        <View className="mx-5 mt-5 mb-5 bg-[#1B4332] p-[22px] rounded-[20px] shadow-sm">
          <Text className="font-title text-[26px] text-white mb-1 leading-tight">
            Ajustes da Conta
          </Text>
          <Text className="font-sans text-[14px] text-white/85 leading-5">
            Gerencie seus dados pessoais, segurança e preferências de acesso.
          </Text>
        </View>

        <View className="px-5 gap-[14px]">
          {/* Card do Perfil com Foto Real Clicável */}
          <View className="bg-white border border-[#e5e7eb] rounded-[20px] p-5 flex-row items-center shadow-sm">
            <TouchableOpacity
              onPress={handlePickAndUploadPhoto}
              activeOpacity={0.8}
              disabled={isUploadingPhoto}
              className="relative mr-4"
            >
              {user?.fotoUrl ? (
                <Image
                  source={{ uri: resolvePhotoUrl(user.fotoUrl) }}
                  className="w-16 h-16 rounded-full border-2 border-[#1B4332] bg-[#f3f4f6]"
                />
              ) : (
                <View className="w-16 h-16 rounded-full bg-[#1B4332] items-center justify-center border-2 border-[#FFEE8C]">
                  <Text className="font-title text-[#FFEE8C] text-[24px]">
                    {user?.nome ? user.nome.charAt(0).toUpperCase() : 'P'}
                  </Text>
                </View>
              )}
              <View className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[#FFEE8C] border-2 border-white items-center justify-center">
                {isUploadingPhoto ? (
                  <ActivityIndicator size="small" color="#1B4332" />
                ) : (
                  <Feather name="camera" size={11} color="#1B4332" />
                )}
              </View>
            </TouchableOpacity>

            <View className="flex-1 min-w-0">
              <Text className="font-title text-[#1B4332] text-[18px] mb-0.5" numberOfLines={1}>
                {user?.nome || 'Paciente Yelo'}
              </Text>
              <Text className="font-sans text-[#6b7280] text-[13px]" numberOfLines={1}>
                {user?.email || 'Conta protegida'}
              </Text>
              <Text className="font-sans text-[#15803d] text-[11.5px] font-semibold mt-1">
                Toque na foto para alterar
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => setEditModalVisible(true)}
              className="w-10 h-10 rounded-full bg-[#f0fdf4] border border-[#bbf7d0] items-center justify-center"
            >
              <Feather name="edit-2" size={16} color="#1B4332" />
            </TouchableOpacity>
          </View>

          {/* DESTAQUE: Troca Rápida de Perfil (Paridade Psi & Admin) */}
          <TouchableOpacity
            onPress={() => setSwitcherVisible(true)}
            activeOpacity={0.85}
            className="bg-[#f0fdf4] border-2 border-[#86efac] rounded-[20px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[52px] h-[52px] rounded-[16px] bg-[#1B4332] items-center justify-center mr-4">
              <Feather name="repeat" size={22} color="#FFEE8C" />
            </View>
            <View className="flex-1">
              <View className="flex-row items-center gap-2 mb-1">
                <Text className="font-title text-[#1B4332] text-[17px]">Alternar Perfil</Text>
                <View className="bg-[#15803d] px-2 py-0.5 rounded-full">
                  <Text className="text-white text-[10px] font-bold">RÁPIDO ⚡</Text>
                </View>
              </View>
              <Text className="font-sans text-[13px] text-[#166534] leading-snug">
                Troque rapidamente entre perfis salvos ou conecte outra conta.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#15803d" />
          </TouchableOpacity>

          {/* 1. Dados Pessoais */}
          <TouchableOpacity
            onPress={() => setEditModalVisible(true)}
            activeOpacity={0.8}
            className="bg-white border border-[#e5e7eb] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#f0fdf4] items-center justify-center mr-4">
              <Feather name="user" size={22} color="#1B4332" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#1B4332] text-[17px] mb-0.5">Meus Dados</Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Altere seu nome completo e e-mail de acesso.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#9ca3af" />
          </TouchableOpacity>

          {/* 2. Segurança e Senha */}
          <TouchableOpacity
            onPress={() => setPasswordModalVisible(true)}
            activeOpacity={0.8}
            className="bg-white border border-[#e5e7eb] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#f0fdf4] items-center justify-center mr-4">
              <Feather name="lock" size={22} color="#1B4332" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#1B4332] text-[17px] mb-0.5">Segurança e Senha</Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Atualize sua senha de acesso com segurança.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#9ca3af" />
          </TouchableOpacity>

          {/* 3. Refazer Questionário */}
          <TouchableOpacity
            onPress={() => router.push('/questionario')}
            activeOpacity={0.8}
            className="bg-white border border-[#e5e7eb] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#e0f2fe] items-center justify-center mr-4">
              <Feather name="refresh-cw" size={22} color="#0284c7" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#1B4332] text-[17px] mb-0.5">Refazer Questionário</Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Atualize suas preferências para novos matches.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#9ca3af" />
          </TouchableOpacity>

          {/* 4. Fale com a Yelo */}
          <TouchableOpacity
            onPress={handleSupportWhatsApp}
            activeOpacity={0.8}
            className="bg-white border border-[#e5e7eb] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#f0fdf4] items-center justify-center mr-4">
              <Feather name="help-circle" size={22} color="#16a34a" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#1B4332] text-[17px] mb-0.5">Fale com a Yelo</Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Suporte humanizado direto com nossa equipe.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#9ca3af" />
          </TouchableOpacity>

          {/* 5. Termos & Privacidade */}
          <TouchableOpacity
            onPress={() => router.push('/termos')}
            activeOpacity={0.8}
            className="bg-white border border-[#e5e7eb] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#e0f2fe] items-center justify-center mr-4">
              <Feather name="file-text" size={22} color="#0284c7" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#1B4332] text-[17px] mb-0.5">Termos de Uso</Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Leia as regras e condições da plataforma.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/privacidade')}
            activeOpacity={0.8}
            className="bg-white border border-[#e5e7eb] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#e0f2fe] items-center justify-center mr-4">
              <Feather name="shield" size={22} color="#0284c7" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#1B4332] text-[17px] mb-0.5">
                Política de Privacidade
              </Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Conheça nossa política de proteção e sigilo.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#9ca3af" />
          </TouchableOpacity>

          {/* 6. Encerrar Sessão (Sair) */}
          <TouchableOpacity
            onPress={() => setLogoutModalVisible(true)}
            activeOpacity={0.8}
            className="bg-white border border-[#fecdd3] rounded-[18px] p-5 flex-row items-center shadow-sm mt-1"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#fff1f2] items-center justify-center mr-4">
              <Feather name="log-out" size={22} color="#e63946" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#e63946] text-[17px] mb-0.5">Encerrar Sessão</Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Sair da sua conta com segurança.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#fda4af" />
          </TouchableOpacity>

          {/* 7. Excluir Conta */}
          <TouchableOpacity
            onPress={() => {
              setDeletePassword('');
              setDeleteModalVisible(true);
            }}
            activeOpacity={0.8}
            className="bg-white border border-[#fee2e2] rounded-[18px] p-5 flex-row items-center shadow-sm"
          >
            <View className="w-[50px] h-[50px] rounded-[16px] bg-[#fef2f2] items-center justify-center mr-4">
              <Feather name="trash-2" size={22} color="#b91c1c" />
            </View>
            <View className="flex-1">
              <Text className="font-title text-[#b91c1c] text-[17px] mb-0.5">
                Excluir Minha Conta
              </Text>
              <Text className="font-sans text-[13px] text-[#6b7280] leading-snug">
                Apagar permanentemente seus dados da Yelo.
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color="#fca5a5" />
          </TouchableOpacity>
        </View>
      </YeloScrollView>

      {/* Modal Bottom-Sheet: Editar Dados Pessoais */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <Pressable className="flex-1" onPress={() => setEditModalVisible(false)} />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            className="bg-white rounded-t-[32px] px-6 pt-4 pb-10"
          >
            <View className="w-11 h-1.5 bg-[#cbd5e1] rounded-full self-center mb-5" />
            <Text className="font-title text-[#1B4332] text-[22px] mb-1">Dados Pessoais</Text>
            <Text className="font-sans text-[#6b7280] text-[14px] mb-5">
              Atualize as informações da sua conta na Yelo.
            </Text>

            <Text className="font-sans font-bold text-[#374151] text-[13px] mb-1.5">
              Nome Completo
            </Text>
            <TextInput
              value={nome}
              onChangeText={setNome}
              placeholder="Seu nome completo"
              autoCapitalize="words"
              className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#111827] mb-4"
            />

            <Text className="font-sans font-bold text-[#374151] text-[13px] mb-1.5">
              E-mail
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="seuemail@exemplo.com"
              autoCapitalize="none"
              keyboardType="email-address"
              className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#111827] mb-6"
            />

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setEditModalVisible(false)}
                className="flex-1 bg-[#f1f5f9] rounded-full py-3.5 items-center justify-center"
              >
                <Text className="font-sans font-bold text-[#475569] text-[14px]">Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSaveProfile}
                disabled={isSaving}
                className="flex-1 bg-[#1B4332] rounded-full py-3.5 items-center justify-center"
              >
                {isSaving ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[14px]">Salvar</Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Modal Bottom-Sheet: Alterar Senha */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <Pressable className="flex-1" onPress={() => setPasswordModalVisible(false)} />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            className="bg-white rounded-t-[32px] px-6 pt-4 pb-10"
          >
            <View className="w-11 h-1.5 bg-[#cbd5e1] rounded-full self-center mb-5" />
            <Text className="font-title text-[#1B4332] text-[22px] mb-1">Alterar Senha</Text>
            <Text className="font-sans text-[#6b7280] text-[14px] mb-5">
              Escolha uma nova senha com pelo menos 6 caracteres.
            </Text>

            <Text className="font-sans font-bold text-[#374151] text-[13px] mb-1.5">
              Senha Atual
            </Text>
            <TextInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Sua senha atual"
              secureTextEntry
              autoCapitalize="none"
              className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#111827] mb-4"
            />

            <Text className="font-sans font-bold text-[#374151] text-[13px] mb-1.5">
              Nova Senha
            </Text>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Mínimo 6 caracteres"
              secureTextEntry
              autoCapitalize="none"
              className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#111827] mb-6"
            />

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setPasswordModalVisible(false)}
                className="flex-1 bg-[#f1f5f9] rounded-full py-3.5 items-center justify-center"
              >
                <Text className="font-sans font-bold text-[#475569] text-[14px]">Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSavePassword}
                disabled={isSavingPassword}
                className="flex-1 bg-[#1B4332] rounded-full py-3.5 items-center justify-center"
              >
                {isSavingPassword ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[14px]">Atualizar</Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Modal Bottom-Sheet: Encerrar Sessão (Igual ao Psi Dashboard) */}
      <Modal
        animationType="slide"
        transparent
        visible={logoutModalVisible}
        onRequestClose={() => setLogoutModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <Pressable className="flex-1" onPress={() => setLogoutModalVisible(false)} />
          <View className="bg-white rounded-t-[32px] px-6 pt-4 pb-10">
            <View className="w-11 h-1.5 bg-[#cbd5e1] rounded-full self-center mb-5" />
            <View className="w-[62px] h-[62px] rounded-full bg-[#fef2f2] items-center justify-center self-center mb-4">
              <Feather name="log-out" size={28} color="#e63946" />
            </View>
            <Text className="font-title text-[#1B4332] text-[22px] text-center mb-2">
              Deseja sair da sua conta?
            </Text>
            <Text className="font-sans text-[#6b7280] text-[14px] text-center leading-5 mb-6">
              Sua sessão será encerrada neste dispositivo. Você poderá entrar novamente quando quiser.
            </Text>

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setLogoutModalVisible(false)}
                disabled={isSigningOut}
                className="flex-1 bg-[#f1f5f9] py-3.5 rounded-full items-center justify-center"
              >
                <Text className="font-sans font-bold text-[#475569] text-[15px]">Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleConfirmLogout}
                disabled={isSigningOut}
                className="flex-1 bg-[#e63946] py-3.5 rounded-full items-center justify-center"
              >
                {isSigningOut ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[15px]">Sair</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Bottom-Sheet: Excluir Conta */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isDeleting) setDeleteModalVisible(false);
        }}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <Pressable
            className="flex-1"
            onPress={() => {
              if (!isDeleting) setDeleteModalVisible(false);
            }}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            className="bg-white rounded-t-[32px] px-6 pt-4 pb-10"
          >
            <View className="w-11 h-1.5 bg-[#cbd5e1] rounded-full self-center mb-5" />
            <Text className="font-title text-[#b91c1c] text-[22px] mb-2">Excluir Conta</Text>
            <Text className="font-sans text-[#4b5563] text-[14px] leading-5 mb-4">
              Esta ação é permanente e removerá todos os seus dados, avaliações e conexões da plataforma.
            </Text>

            <Text className="font-sans font-bold text-[#374151] text-[13px] mb-1.5">
              Confirme sua senha atual (ou digite EXCLUIR se entrou com Google)
            </Text>
            <TextInput
              value={deletePassword}
              onChangeText={setDeletePassword}
              placeholder="Sua senha"
              secureTextEntry
              autoCapitalize="none"
              editable={!isDeleting}
              className="bg-[#f8fafc] border border-[#e2e8f0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#111827] mb-6"
            />

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setDeleteModalVisible(false)}
                disabled={isDeleting}
                className="flex-1 bg-[#f1f5f9] rounded-full py-3.5 items-center justify-center"
              >
                <Text className="font-sans font-bold text-[#475569] text-[14px]">Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleDeleteAccount}
                disabled={isDeleting}
                className="flex-1 bg-[#b91c1c] rounded-full py-3.5 items-center justify-center"
              >
                {isDeleting ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[14px]">Excluir Conta</Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <ProfileSwitcherModal
        visible={switcherVisible}
        onClose={() => setSwitcherVisible(false)}
        currentRole="patient"
      />
    </View>
  );
}
