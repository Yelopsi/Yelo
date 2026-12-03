import React, { useState } from 'react';
import { 
  View, 
  Text, 
  TouchableOpacity, 
  Alert, 
  Modal, 
  TextInput, 
  ActivityIndicator, 
  Linking 
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRootNavigation, useRouter } from 'expo-router';
import YeloScrollView from '../../components/YeloScrollView';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { logoutToHome } from '../../utils/navigation';

export default function AjustesHubScreen() {
  const router = useRouter();
  const rootNavigation = useRootNavigation();
  const { user, signOut } = useAuth();

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [nome, setNome] = useState(user?.nome || '');
  const [isSaving, setIsSaving] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleLogout = () => {
    Alert.alert(
      "Sair",
      "Tem certeza que deseja encerrar sua sessão?",
      [
        { text: "Cancelar", style: "cancel" },
        { 
          text: "Sair", 
          style: "destructive", 
          onPress: async () => {
            await logoutToHome(signOut, router, rootNavigation);
          }
        }
      ]
    );
  };

  const handleSaveProfile = async () => {
    if (!nome.trim()) {
      Alert.alert("Aviso", "O nome não pode ficar em branco.");
      return;
    }

    try {
      setIsSaving(true);
      await api.put('/api/patients/me', { nome: nome.trim() });
      Alert.alert("Sucesso", "Seus dados foram atualizados.");
      setEditModalVisible(false);
    } catch (e: any) {
      Alert.alert("Erro", e.response?.data?.error || "Falha ao atualizar dados.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword.trim()) {
      Alert.alert("Atenção", "Informe sua senha (ou digite EXCLUIR se entrou pelo Google) para confirmar.");
      return;
    }

    try {
      setIsDeleting(true);
      await api.delete('/api/patients/me', { data: { senha: deletePassword } });
      setDeleteModalVisible(false);
      setDeletePassword('');
      Alert.alert("Conta excluída", "Sua conta foi removida com sucesso.");
      await logoutToHome(signOut, router, rootNavigation);
    } catch (e: any) {
      Alert.alert("Erro", e.response?.data?.error || "Não foi possível excluir sua conta.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSupportWhatsApp = () => {
    const msg = encodeURIComponent("Olá! Sou usuário da Yelo e gostaria de tirar uma dúvida ou pedir suporte.");
    Linking.openURL(`https://wa.me/5511988887723?text=${msg}`).catch(() => {
      Alert.alert("Suporte", "Você também pode nos enviar um e-mail em suporte@yelopsi.com.br");
    });
  };

  return (
    <YeloScrollView className="flex-1 bg-[#f9fafb]" contentContainerStyle={{ padding: 20, paddingBottom: 110 }}>
      
      <View className="mb-[25px]">
        <Text className="font-title text-[#1B4332] text-[28px] mb-[4px]">Ajustes</Text>
        <Text className="font-sans text-[#666] text-[15px]">Gerencie sua conta e suas preferências pessoais.</Text>
      </View>

      {/* Card Perfil do Usuário */}
      <View className="bg-white rounded-[20px] p-5 mb-5 border border-[#f0f0f0] shadow-sm flex-row items-center">
        <View className="w-14 h-14 rounded-full bg-[#1B4332] items-center justify-center mr-4">
          <Text className="font-title text-[#FFEE8C] text-[22px]">
            {user?.nome ? user.nome.charAt(0).toUpperCase() : 'P'}
          </Text>
        </View>
        <View className="flex-1">
          <Text className="font-title text-[#333] text-[18px] mb-0.5">{user?.nome || 'Paciente Yelo'}</Text>
          <Text className="font-sans text-[#777] text-[13px]">{user?.email || 'Conta protegida'}</Text>
        </View>
        <TouchableOpacity 
          onPress={() => setEditModalVisible(true)}
          className="w-10 h-10 rounded-full bg-[#f8f9fa] items-center justify-center border border-[#eee]"
        >
          <Feather name="edit-2" size={16} color="#1B4332" />
        </TouchableOpacity>
      </View>

      <View className="gap-[15px]">
        {/* Card Minha Conta */}
        <TouchableOpacity 
          onPress={() => setEditModalVisible(true)}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#f0f0f0] shadow-sm"
        >
          <View className="w-[50px] h-[50px] bg-[#f3f4f6] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="user" size={22} color="#4b5563" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#333] text-[17px] mb-[2px]">Meus Dados</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Nome de exibição e dados cadastrais</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#ccc" />
        </TouchableOpacity>

        {/* Card Suporte */}
        <TouchableOpacity 
          onPress={handleSupportWhatsApp}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#f0f0f0] shadow-sm"
        >
          <View className="w-[50px] h-[50px] bg-[#e8f5e9] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="help-circle" size={22} color="#16a34a" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#333] text-[17px] mb-[2px]">Fale com a Yelo</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Dúvidas, suporte ou falar com nossa equipe</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#ccc" />
        </TouchableOpacity>

        {/* Card Termos de Uso e Política de Privacidade */}
        <TouchableOpacity 
          onPress={() => router.push('/termos')}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#f0f0f0] shadow-sm"
        >
          <View className="w-[50px] h-[50px] bg-[#e0f2fe] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="file-text" size={22} color="#0284c7" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#333] text-[17px] mb-[2px]">Termos de Uso</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Leia as regras e condições da plataforma</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#ccc" />
        </TouchableOpacity>

        <TouchableOpacity 
          onPress={() => router.push('/privacidade')}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#f0f0f0] shadow-sm mt-[10px]"
        >
          <View className="w-[50px] h-[50px] bg-[#e0f2fe] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="shield" size={22} color="#0284c7" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#333] text-[17px] mb-[2px]">Política de Privacidade</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Conheça nossa política de proteção e sigilo</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#ccc" />
        </TouchableOpacity>

        {/* Card Site Público */}
        <TouchableOpacity 
          onPress={() => router.push('/')}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#f0f0f0] shadow-sm mt-[10px]"
        >
          <View className="w-[50px] h-[50px] bg-[#f0fdf4] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="globe" size={22} color="#1B4332" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#333] text-[17px] mb-[2px]">Página Inicial & Blog</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Explorar início, Blog, FAQ e páginas abertas da Yelo</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#ccc" />
        </TouchableOpacity>

        {/* Card Sair */}
        <TouchableOpacity 
          onPress={handleLogout}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#fca5a5] shadow-sm mt-[10px]"
        >
          <View className="w-[50px] h-[50px] bg-[#fef2f2] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="log-out" size={22} color="#e63946" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#e63946] text-[17px] mb-[2px]">Encerrar Sessão</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Sair da conta neste dispositivo</Text>
          </View>
        </TouchableOpacity>

        {/* Card Excluir Conta */}
        <TouchableOpacity
          onPress={() => {
            setDeletePassword('');
            setDeleteModalVisible(true);
          }}
          className="bg-white rounded-[20px] p-[20px] flex-row items-center border border-[#fee2e2] shadow-sm mt-[10px]"
        >
          <View className="w-[50px] h-[50px] bg-[#fef2f2] rounded-[16px] items-center justify-center mr-[15px]">
            <Feather name="trash-2" size={22} color="#b91c1c" />
          </View>
          <View className="flex-1">
            <Text className="font-title text-[#b91c1c] text-[17px] mb-[2px]">Excluir Minha Conta</Text>
            <Text className="font-sans text-[#666] text-[13px] leading-[18px]">Apagar permanentemente seus dados da Yelo</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#fca5a5" />
        </TouchableOpacity>
      </View>

      {/* Modal de Edição de Dados */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View className="flex-1 bg-black/60 items-center justify-center p-6">
          <View className="bg-white rounded-[24px] p-6 w-full max-w-[420px] shadow-xl">
            <Text className="font-title text-[#1B4332] text-[22px] mb-2">Editar Meus Dados</Text>
            <Text className="font-sans text-[#666] text-[14px] mb-5">
              Atualize as informações do seu perfil na Yelo.
            </Text>

            <Text className="font-sans font-bold text-[#444] text-[13px] mb-1.5">Nome Completo</Text>
            <TextInput 
              value={nome}
              onChangeText={setNome}
              placeholder="Seu nome"
              autoCorrect={true}
              spellCheck={true}
              autoCapitalize="words"
              className="bg-[#f8f9fa] border border-[#e0e0e0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#333] mb-5"
            />

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setEditModalVisible(false)}
                className="flex-1 border border-[#ccc] rounded-full py-3 items-center justify-center"
              >
                <Text className="font-sans font-bold text-[#666] text-[14px]">Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSaveProfile}
                disabled={isSaving}
                className="flex-1 bg-[#1B4332] rounded-full py-3 items-center justify-center"
              >
                {isSaving ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[14px]">Salvar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Exclusão de Conta */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!isDeleting) setDeleteModalVisible(false); }}
      >
        <View className="flex-1 bg-black/60 items-center justify-center p-6">
          <View className="bg-white rounded-[24px] p-6 w-full max-w-[420px] shadow-xl">
            <Text className="font-title text-[#b91c1c] text-[22px] mb-2">Excluir Conta</Text>
            <Text className="font-sans text-[#555] text-[14px] leading-[20px] mb-4">
              Esta ação é permanente e removerá todos os seus dados, avaliações e mensagens da plataforma.
            </Text>

            <Text className="font-sans font-bold text-[#444] text-[13px] mb-1.5">
              Confirme sua senha atual (ou digite EXCLUIR se entrou com Google)
            </Text>
            <TextInput
              value={deletePassword}
              onChangeText={setDeletePassword}
              placeholder="Sua senha"
              secureTextEntry
              autoCapitalize="none"
              editable={!isDeleting}
              className="bg-[#f8f9fa] border border-[#e0e0e0] rounded-[14px] px-4 py-3 font-sans text-[15px] text-[#333] mb-5"
            />

            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setDeleteModalVisible(false)}
                disabled={isDeleting}
                className="flex-1 border border-[#ccc] rounded-full py-3 items-center justify-center"
              >
                <Text className="font-sans font-bold text-[#666] text-[14px]">Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleDeleteAccount}
                disabled={isDeleting}
                className="flex-1 bg-[#b91c1c] rounded-full py-3 items-center justify-center"
              >
                {isDeleting ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <Text className="font-sans font-bold text-white text-[14px]">Excluir</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </YeloScrollView>
  );
}
