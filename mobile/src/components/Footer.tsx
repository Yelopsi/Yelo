import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Image, Dimensions, Linking } from 'react-native';

const { width } = Dimensions.get('window');
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { FontAwesome5, Feather } from '@expo/vector-icons';

interface FooterProps {
  topBgColor?: string;
}

export default function Footer({ topBgColor = '#ffffff' }: FooterProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);

  return (
    <View style={{ backgroundColor: topBgColor }}>
      {/* ONDA DE DIVISÃO (Transição para o Footer) 1:1 com views/partials/footer.ejs */}
      <View style={{ width: '100%', height: 70, backgroundColor: topBgColor, overflow: 'hidden', marginBottom: -1 }}>
        <Svg viewBox="0 0 1200 120" width="100%" height={70} preserveAspectRatio="none">
          <Path
            fill="#1B4332"
            d="M985.66,92.83C906.67,72,823.78,31,743.84,14.19c-82.26-17.34-168.06-16.33-250.45.39-57.84,11.73-114,31.07-172,41.86A600.21,600.21,0,0,1,0,27.35V120H1200V95.8C1132.19,118.92,1055.71,111.31,985.66,92.83Z"
          />
        </Svg>
      </View>

      <View className="bg-[#1B4332] px-6 pt-10 pb-[120px]">
        <View className="max-w-[1200px] mx-auto w-full">

          {/* BLOCO 1: NEWSLETTER */}
          <View className="mb-10 items-center">
            <Text className="font-title text-white text-[20px] mb-2 text-center">Fique por dentro</Text>
            <Text className="font-sans text-white/70 text-[15px] mb-5 text-center leading-relaxed">
              Receba dicas de saúde mental e novidades da plataforma direto no seu e-mail.
            </Text>

            <View className="w-full max-w-[400px]">
              <View className="flex-col gap-3 w-full">
                <TextInput
                  className="w-full bg-white/10 border border-white/20 rounded-[50px] px-5 py-3 text-white font-sans text-[16px]"
                  placeholder="seu.email@exemplo.com"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  activeOpacity={0.8}
                  className="bg-[#FFEE8C] rounded-[50px] py-3 px-8 self-center"
                >
                  <Text className="font-black text-[#1B4332] text-[15px]">Inscrever</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setConsent(!consent)}
                className="flex-row items-center justify-center mt-4 gap-2"
              >
                <View className={`w-5 h-5 rounded border ${consent ? 'bg-[#FFEE8C] border-[#FFEE8C]' : 'border-white/40'} items-center justify-center`}>
                  {consent && <Feather name="check" size={14} color="#1B4332" />}
                </View>
                <Text className="font-sans text-white/60 text-[13px]">
                  Aceito receber comunicações da Yelo.
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* BLOCO 2: PLATAFORMA */}
          <View className="mb-10 items-center">
            <Text className="font-title text-white text-[20px] mb-4">Plataforma</Text>
            <View className="flex-row flex-wrap justify-center gap-x-6 gap-y-4">
              <TouchableOpacity onPress={() => router.push('/')}><Text className="font-sans text-[#adb5bd] text-[15px]">Início</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/sobre_psis')}><Text className="font-sans text-[#adb5bd] text-[15px]">Nossos Psicólogos</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/perguntas')}><Text className="font-sans text-[#adb5bd] text-[15px]">Pergunte</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/profissionais')}><Text className="font-sans text-[#adb5bd] text-[15px]">Para Profissionais</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/blog')}><Text className="font-sans text-[#adb5bd] text-[15px]">Blog</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/faq')}><Text className="font-sans text-[#adb5bd] text-[15px]">FAQ</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/banco_de_talentos')}><Text className="font-sans text-[#adb5bd] text-[15px]">Banco de Talentos</Text></TouchableOpacity>
            </View>
          </View>

          {/* BLOCO 3: RECURSOS GRATUITOS */}
          <View className="mb-10 items-center">
            <Text className="font-title text-white text-[20px] mb-4">Recursos gratuitos</Text>
            <View className="flex-row flex-wrap justify-center gap-x-6 gap-y-4 mb-5">
              <TouchableOpacity onPress={() => router.push('/ferramentas' as any)}><Text className="font-sans text-[#FFEE8C] font-bold text-[15px]">Todas as Ferramentas</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/ferramentas/teste-terapia')}><Text className="font-sans text-[#adb5bd] text-[15px]">Terapia Ideal</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/ferramentas/sos-ansiedade')}><Text className="font-sans text-[#adb5bd] text-[15px]">SOS Ansiedade</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/ferramentas/roda-da-vida')}><Text className="font-sans text-[#adb5bd] text-[15px]">Roda da Vida</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/ferramentas/calculadora-psi')}><Text className="font-sans text-[#adb5bd] text-[15px]">Calc. Honorários</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/ferramentas/gerador-bio')}><Text className="font-sans text-[#adb5bd] text-[15px]">Gerador de Bio</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => Linking.openURL('https://site.cfp.org.br/wp-content/uploads/2012/07/codigo_etica.pdf')}><Text className="font-sans text-[#adb5bd] text-[15px]">Código de Ética</Text></TouchableOpacity>
            </View>

            {/* Botão Apoio à Mulher */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/ajuda_mulher')}
              className="flex-row items-center bg-[#8b5cf6] border border-[#7c3aed] px-5 py-2.5 rounded-[50px] shadow-[0_4px_15px_rgba(139,92,246,0.3)] mt-2"
            >
              <Feather name="info" size={16} color="white" className="mr-2" />
              <Text className="font-black text-white text-[15px] ml-2">Apoio à Mulher</Text>
            </TouchableOpacity>
          </View>

          {/* BLOCO 4: CONECTE-SE */}
          <View className="mb-10 items-center">
            <Text className="font-title text-white text-[20px] mb-4">Conecte-se</Text>
            <View className="flex-row justify-center gap-4 mb-8">
              <View className="w-11 h-11 rounded-full bg-white/5 border border-white/20 items-center justify-center">
                <FontAwesome5 name="instagram" size={20} color="white" />
              </View>
              <View className="w-11 h-11 rounded-full bg-white/5 border border-white/20 items-center justify-center">
                <FontAwesome5 name="tiktok" size={18} color="white" />
              </View>
              <View className="w-11 h-11 rounded-full bg-white/5 border border-white/20 items-center justify-center">
                <FontAwesome5 name="linkedin-in" size={18} color="white" />
              </View>
              <View className="w-11 h-11 rounded-full bg-white/5 border border-white/20 items-center justify-center">
                <FontAwesome5 name="spotify" size={20} color="white" />
              </View>
            </View>

            {/* BAIXE O NOSSO APP */}
            <Text className="font-title text-white text-[18px] mb-4">Baixe o nosso App</Text>
            <View className="flex-row gap-4 justify-center">

              <View className="relative opacity-60">
                <View className="bg-black border border-white/30 rounded-lg px-3 py-2 flex-row items-center gap-2">
                  <FontAwesome5 name="google-play" size={18} color="white" />
                  <View>
                    <Text className="text-[9px] text-white/80 uppercase font-sans">Disponível no</Text>
                    <Text className="text-[14px] text-white font-sans font-semibold">Google Play</Text>
                  </View>
                </View>
                <View className="absolute -top-2 -right-2 bg-[#FFEE8C] px-1.5 py-0.5 rounded shadow">
                  <Text className="text-[#1B4332] text-[8px] font-black tracking-wider">EM BREVE</Text>
                </View>
              </View>

              <View className="relative opacity-60">
                <View className="bg-black border border-white/30 rounded-lg px-3 py-2 flex-row items-center gap-2">
                  <FontAwesome5 name="apple" size={22} color="white" />
                  <View>
                    <Text className="text-[9px] text-white/80 uppercase font-sans">Baixar na</Text>
                    <Text className="text-[14px] text-white font-sans font-semibold">App Store</Text>
                  </View>
                </View>
                <View className="absolute -top-2 -right-2 bg-[#FFEE8C] px-1.5 py-0.5 rounded shadow">
                  <Text className="text-[#1B4332] text-[8px] font-black tracking-wider">EM BREVE</Text>
                </View>
              </View>

            </View>
          </View>

          {/* DIVISOR */}
          <View className="h-px bg-white/10 w-full mb-6" />

          {/* BASE LEGAL & COPYRIGHT */}
          <View className="items-center">
            <Text className="font-sans text-white/60 text-[14px] text-center mb-1">
              <Text className="font-bold text-white">yelo</Text> 💛 Saúde Mental
            </Text>
            <Text className="font-sans text-white/60 text-[14px] text-center mb-5">
              Responsável Técnico:{"\n"}<Text className="font-semibold text-white">Anderson Costa | CRP 06/190861</Text>
            </Text>

            <View className="flex-row justify-center gap-4 mb-5 flex-wrap">
              <TouchableOpacity onPress={() => router.push('/termos')}><Text className="font-sans text-[#adb5bd] text-[13px]">Termos de Uso</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/privacidade')}><Text className="font-sans text-[#adb5bd] text-[13px]">Privacidade</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/mapa_site')}><Text className="font-sans text-[#adb5bd] text-[13px]">Mapa do Site</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/contato')}><Text className="font-sans text-[#adb5bd] text-[13px]">Contato</Text></TouchableOpacity>
            </View>

            <Text className="font-sans text-white/60 text-[13px] text-center">
              © 2026 yelo Saúde Mental. Todos os direitos reservados.
            </Text>
            <Text className="font-sans text-white/40 text-[11px] text-center mt-1">
              CNPJ: 64.518.011/0001-40
            </Text>
          </View>

        </View>
      </View>
    </View>
  );
}
